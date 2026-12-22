// Convites: um código de uso único, com validade, que a pessoa troca por um acesso na página /entrar/<código>.
// O token verdadeiro só nasce quando o convite é resgatado, e nunca aparece na página nem no QR code.
import crypto from "node:crypto";
import { loadTokens, saveTokens } from "./tokens.mjs";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sem 0/O/1/I, que se confundem
export const REPLAY_WINDOW_MS = 15 * 60 * 1000;      // depois de resgatado, a mesma página ainda mostra a conexão por 15 min
export const DEFAULT_DAYS = 7;

export function initInvites(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS invites (
    code TEXT PRIMARY KEY, tenant TEXT NOT NULL, name TEXT NOT NULL,
    created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, redeemed_at INTEGER, token TEXT)`);
}

export const normalizeCode = (s) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const formatCode = (c) => c.match(/.{1,4}/g).join("-");

export function createInvite(db, { tenant, name, days = DEFAULT_DAYS, user = null, now = Date.now() }) {
  let code = "";
  for (let i = 0; i < 12; i++) code += ALPHABET[crypto.randomInt(ALPHABET.length)];
  db.prepare("INSERT INTO invites(code,tenant,name,created_at,expires_at) VALUES(?,?,?,?,?)").run(code, tenant, name, now, now + days * 86400000);
  if (user) db.prepare("UPDATE invites SET user=? WHERE code=?").run(user, code);
  return formatCode(code);
}

// "valid" (pode resgatar), "used", "expired" ou "invalid"
export function inviteState(db, rawCode, now = Date.now()) {
  const row = db.prepare("SELECT * FROM invites WHERE code=?").get(normalizeCode(rawCode));
  if (!row) return { state: "invalid" };
  if (row.redeemed_at) return now - row.redeemed_at <= REPLAY_WINDOW_MS ? { state: "valid", row } : { state: "used", row };
  if (now > row.expires_at) return { state: "expired", row };
  return { state: "valid", row };
}

export function redeemInvite(db, rawCode, { tokensFile, now = Date.now() }) {
  const { state, row } = inviteState(db, rawCode, now);
  if (state !== "valid") return { ok: false, reason: state };
  if (row.redeemed_at && row.token) return { ok: true, token: row.token, tenant: row.tenant, name: row.name };

  const tokens = loadTokens(tokensFile);
  const taken = new Set(Object.values(tokens).map((v) => (v.name ?? "").toLowerCase()));
  let name = row.name, n = 2;
  while (taken.has(name.toLowerCase())) name = `${row.name} (${n++})`;
  const token = crypto.randomBytes(24).toString("hex");
  tokens[token] = { tenant: row.tenant, name, ...(row.user ? { user: row.user } : {}) };
  saveTokens(tokensFile, tokens);
  db.prepare("UPDATE invites SET redeemed_at=?, token=? WHERE code=?").run(now, token, row.code);
  return { ok: true, token, tenant: row.tenant, name };
}

// Apaga o token guardado dos convites cuja janela de reenvio já passou.
export function purgeInvites(db, now = Date.now()) {
  db.prepare("UPDATE invites SET token=NULL WHERE redeemed_at IS NOT NULL AND redeemed_at < ?").run(now - REPLAY_WINDOW_MS);
}

export function listInvites(db, now = Date.now()) {
  return db.prepare("SELECT * FROM invites ORDER BY created_at DESC").all().map((r) => ({
    code: formatCode(r.code), tenant: r.tenant, name: r.name,
    status: r.redeemed_at ? "usado" : now > r.expires_at ? "expirado" : "aberto",
    expires: new Date(r.expires_at).toISOString().slice(0, 10),
    expiresAt: r.expires_at,
    user: r.user ?? "",
  }));
}

export function deleteInvite(db, rawCode) {
  return db.prepare("DELETE FROM invites WHERE code=?").run(normalizeCode(rawCode)).changes > 0;
}

/** Renames an invitation and, with days, gives it a new deadline. A used one can only be renamed. */
export function updateInvite(db, rawCode, { name, days = null, now = Date.now() }) {
  const code = normalizeCode(rawCode);
  const changed = db.prepare("UPDATE invites SET name=? WHERE code=?").run(name, code).changes > 0;
  if (changed && days) db.prepare("UPDATE invites SET expires_at=? WHERE code=? AND redeemed_at IS NULL").run(now + days * 86400000, code);
  return changed;
}

/** Removes a vault's used and expired invitations. */
export function cleanInvites(db, tenant, now = Date.now()) {
  return db.prepare("DELETE FROM invites WHERE tenant=? AND (redeemed_at IS NOT NULL OR expires_at<?)").run(tenant, now).changes;
}
