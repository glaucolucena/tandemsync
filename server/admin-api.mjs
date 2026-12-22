// Web management screen (/admin): invitations, accesses and devices.
// Off unless ADMIN_PASSWORD is set. No cookies: the password travels in a header
// sent only by the page's own script, so another site cannot act on a signed-in admin.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { loadTokens, saveTokens } from "./tokens.mjs";
import { createInvite, listInvites, deleteInvite, DEFAULT_DAYS } from "./invites.mjs";
import { renderAdminPage } from "./admin-page.mjs";

export const MIN_PASSWORD = 12;
const MAX_FAILURES = 10;
const WINDOW_MS = 10 * 60 * 1000;
const VAULT_NAME = /^[A-Za-z0-9_-]{1,40}$/;

const digest = (s) => crypto.createHash("sha256").update(String(s)).digest();
/** Public id of an access: identifies it without revealing the token. */
export const accessId = (token) => digest(token).toString("hex").slice(0, 16);

export function createAdmin({ db, dataDir, tokensFile, publicUrl, password, readBody, onRevoke }) {
  const enabled = password.length >= MIN_PASSWORD;
  if (password && !enabled) console.warn(`ADMIN_PASSWORD ignored: use at least ${MIN_PASSWORD} characters`);
  const failures = new Map(); // ip -> { n, since }

  // The last X-Forwarded-For entry is the one added by the reverse proxy; earlier ones can be forged.
  const ipOf = (req) => String(req.headers["x-forwarded-for"] ?? "").split(",").pop().trim() || req.socket.remoteAddress || "?";

  function check(req) {
    const ip = ipOf(req), now = Date.now();
    let f = failures.get(ip);
    if (f && now - f.since > WINDOW_MS) { failures.delete(ip); f = undefined; }
    if (f && f.n >= MAX_FAILURES) return 429;
    const header = req.headers.authorization ?? "";
    let given = "";
    try { given = header.startsWith("Admin ") ? Buffer.from(header.slice(6), "base64").toString("utf8") : ""; } catch { /* not base64 */ }
    if (crypto.timingSafeEqual(digest(given), digest(password))) return 200;
    failures.set(ip, { n: (f?.n ?? 0) + 1, since: f?.since ?? now });
    return 401;
  }

  function devices() {
    const out = [];
    const root = path.join(dataDir, "blobs");
    const dirs = (p) => (fs.existsSync(p) ? fs.readdirSync(p, { withFileTypes: true }) : []);
    const walk = (dir, vault, depth) => {
      for (const e of dirs(dir)) {
        const full = path.join(dir, e.name);
        if (!e.isDirectory()) continue;
        if (e.name !== ".tandemsync-devices") { if (depth < 4) walk(full, vault, depth + 1); continue; }
        for (const file of dirs(full)) {
          try {
            const d = JSON.parse(fs.readFileSync(path.join(full, file.name), "utf8"));
            out.push({ vault, name: String(d.name ?? ""), version: String(d.version ?? ""), seen: Number(d.seen) || 0 });
          } catch { /* half-written or foreign file */ }
        }
      }
    };
    for (const v of dirs(root)) if (v.isDirectory()) walk(path.join(root, v.name), v.name, 0);
    return out.sort((a, b) => b.seen - a.seen);
  }

  function state() {
    const accesses = Object.entries(loadTokens(tokensFile)).map(([t, v]) => ({ id: accessId(t), vault: v.tenant ?? v.vault, name: v.name ?? "" }));
    const invites = listInvites(db).map((i) => ({ ...i, url: i.status === "aberto" && publicUrl ? `${publicUrl}/entrar/${i.code}` : "" }));
    const notes = db.prepare("SELECT tenant, COUNT(*) n FROM vault_files WHERE deleted=0 GROUP BY tenant").all();
    const names = new Set([...accesses.map((a) => a.vault), ...notes.map((r) => r.tenant)]);
    const vaults = [...names].sort().map((name) => ({ name, files: notes.find((r) => r.tenant === name)?.n ?? 0 }));
    return { vaults, accesses, invites, devices: devices(), publicUrl };
  }

  const actions = {
    invite({ vault, name, days = DEFAULT_DAYS }) {
      const label = String(name ?? "").trim();
      if (!VAULT_NAME.test(vault ?? "")) return [400, { error: "vault" }];
      if (!label || label.length > 60) return [400, { error: "name" }];
      const d = Number(days);
      if (!Number.isFinite(d) || d <= 0 || d > 90) return [400, { error: "days" }];
      if (!publicUrl) return [400, { error: "public_url" }];
      const code = createInvite(db, { tenant: vault, name: label, days: d });
      return [200, { code, url: `${publicUrl}/entrar/${code}` }];
    },
    uninvite({ code }) {
      return deleteInvite(db, code) ? [200, { ok: true }] : [404, { error: "not_found" }];
    },
    revoke({ id }) {
      const tokens = loadTokens(tokensFile);
      const token = Object.keys(tokens).find((t) => accessId(t) === id);
      if (!token) return [404, { error: "not_found" }];
      delete tokens[token];
      saveTokens(tokensFile, tokens);
      // A used invitation could hand the same token out again for a few minutes.
      db.prepare("UPDATE invites SET token=NULL, redeemed_at=1 WHERE token=?").run(token);
      onRevoke();
      return [200, { ok: true }];
    },
  };

  const send = (res, status, body) => {
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify(body));
  };

  /** Returns true when the request was one of ours. */
  return async function handleAdmin(req, res, url) {
    const isPage = url.pathname === "/admin" || url.pathname === "/admin/";
    const isApi = url.pathname.startsWith("/admin/api/");
    if (!enabled || (!isPage && !isApi)) return false;
    if (isPage && req.method === "GET") {
      const nonce = crypto.randomBytes(16).toString("base64");
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "content-security-policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
        "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff",
      });
      res.end(renderAdminPage({ nonce }));
      return true;
    }
    const status = check(req);
    if (status !== 200) { send(res, status, { error: status === 429 ? "too_many" : "password" }); return true; }
    const action = url.pathname.slice("/admin/api/".length);
    if (req.method === "GET" && action === "state") { send(res, 200, state()); return true; }
    if (req.method === "POST" && Object.hasOwn(actions, action)) {
      let body;
      try { body = JSON.parse((await readBody(req)).toString("utf8")); } catch { send(res, 400, { error: "body" }); return true; }
      send(res, ...actions[action](body ?? {}));
      return true;
    }
    send(res, 404, { error: "not_found" });
    return true;
  };
}
