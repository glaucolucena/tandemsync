// Web management screen (/admin): accounts, vaults, devices and invitations.
// Off unless ADMIN_PASSWORD is set. That value is the setup key: it is the
// temporary password of the first account and recovers a forgotten one. No cookies: the session travels
// in a header sent only by the page's own script.
import crypto from "node:crypto";
import { loadTokens, saveTokens } from "./tokens.mjs";
import { createInvite, listInvites, updateInvite, deleteInvite, cleanInvites, DEFAULT_DAYS } from "./invites.mjs";
import * as acc from "./accounts.mjs";
import { renderAdminPage } from "./admin-page.mjs";

export const MIN_PASSWORD = 12;
const MAX_FAILURES = 10;
const WINDOW_MS = 10 * 60 * 1000;
const VAULT_NAME = /^[A-Za-z0-9_-]{1,40}$/;

const fail = (status, error) => [status, { error }];
const ok = (body = { ok: true }) => [200, body];
const same = (a, b) => {
  const h = (s) => crypto.createHash("sha256").update(String(s)).digest();
  return crypto.timingSafeEqual(h(a), h(b));
};
const label = (v) => { const s = String(v ?? "").trim(); return s && s.length <= 60 ? s : null; };
const validDays = (v) => { const d = Number(v); return Number.isFinite(d) && d > 0 && d <= 90 ? d : null; };

export function createAdmin({ db, tokensFile, publicUrl, password: setupKey, readBody, onRevoke }) {
  const enabled = setupKey.length >= MIN_PASSWORD;
  if (setupKey && !enabled) console.warn(`ADMIN_PASSWORD ignored: use at least ${MIN_PASSWORD} characters`);
  acc.initAccounts(db);
  const failures = new Map(); // ip -> { n, since }

  // The last X-Forwarded-For entry is the one added by the reverse proxy; earlier ones can be forged.
  const ipOf = (req) => String(req.headers["x-forwarded-for"] ?? "").split(",").pop().trim() || req.socket.remoteAddress || "?";
  const locked = (ip) => {
    const f = failures.get(ip);
    if (f && Date.now() - f.since > WINDOW_MS) failures.delete(ip);
    return (failures.get(ip)?.n ?? 0) >= MAX_FAILURES;
  };
  const miss = (ip) => { const f = failures.get(ip); failures.set(ip, { n: (f?.n ?? 0) + 1, since: f?.since ?? Date.now() }); };

  const newPassword = (p) => (String(p ?? "").length >= acc.MIN_LOGIN_PASSWORD ? String(p) : null);
  const signedIn = (login) => ok({ session: acc.openSession(db, login), login, mustChange: acc.mustChange(db, login) });

  // Actions that need no session. Each wrong answer counts towards the lock.
  const open = {
    async recover(body, ip) {
      if (!same(body.key ?? "", setupKey)) { miss(ip); return fail(401, "key"); }
      const name = acc.normalizeLogin(body.login), password = newPassword(body.password);
      if (!password) return fail(400, "short");
      if (!acc.hasUser(db, name)) return fail(404, "no_user");
      await acc.setPassword(db, name, password);
      return signedIn(name);
    },
    async login(body, ip) {
      const name = acc.normalizeLogin(body.login);
      // First access ever: the setup key is the temporary password of the first account.
      if (acc.countUsers(db) === 0) {
        if (!same(body.password ?? "", setupKey)) { miss(ip); return fail(401, "credentials"); }
        if (!acc.LOGIN.test(name)) return fail(400, "login");
        await acc.setPassword(db, name, setupKey, { temporary: true });
        return signedIn(name);
      }
      if (!(await acc.checkPassword(db, name, body.password ?? ""))) { miss(ip); return fail(401, "credentials"); }
      return signedIn(name);
    },
  };

  /** A new temporary password, shown once to whoever asked for it. */
  async function invitePerson(name) {
    const password = acc.temporaryPassword();
    await acc.setPassword(db, name, password, { temporary: true });
    return ok({ login: name, temporary: password });
  }

  const tokenById = (tokens, id) => Object.keys(tokens).find((t) => acc.accessId(t) === id);
  const fileCount = (vault) => db.prepare("SELECT COUNT(*) n FROM vault_files WHERE tenant=? AND deleted=0").get(vault).n;

  function state(login) {
    const vaults = new Map();
    const vault = (name) => {
      if (!vaults.has(name)) vaults.set(name, { name, files: 0, bytes: 0, accesses: [], invites: [] });
      return vaults.get(name);
    };
    for (const r of db.prepare("SELECT name FROM vaults").all()) vault(r.name);
    for (const r of db.prepare("SELECT tenant, COUNT(*) n, SUM(size) b FROM vault_files WHERE deleted=0 GROUP BY tenant").all())
      Object.assign(vault(r.tenant), { files: r.n, bytes: r.b ?? 0 });
    const seen = new Map(db.prepare("SELECT * FROM access_seen").all().map((r) => [r.id, r]));
    for (const [token, v] of Object.entries(loadTokens(tokensFile))) {
      const id = acc.accessId(token), s = seen.get(id);
      vault(v.tenant ?? v.vault).accesses.push({ id, name: v.name ?? "", seen: s?.seen ?? 0, device: s?.device ?? "", version: s?.version ?? "" });
    }
    for (const i of listInvites(db))
      vault(i.tenant).invites.push({ code: i.code, name: i.name, status: i.status, expiresAt: i.expiresAt, url: i.status === "aberto" && publicUrl ? `${publicUrl}/entrar/${i.code}` : "" });
    return { login, users: acc.listUsers(db), publicUrl, vaults: [...vaults.values()].sort((a, b) => a.name.localeCompare(b.name)) };
  }

  const actions = {
    logout: (_body, { token }) => { acc.closeSession(db, token); return ok(); },
    async password(body, { login }) {
      const forced = acc.mustChange(db, login);
      if (!forced && !(await acc.checkPassword(db, login, body.current ?? ""))) return fail(403, "current");
      const password = newPassword(body.password);
      if (!password) return fail(400, "short");
      if (await acc.checkPassword(db, login, password)) return fail(400, "same");
      await acc.setPassword(db, login, password);
      return signedIn(login);
    },
    async "user-add"(body) {
      const name = acc.normalizeLogin(body.login);
      if (!acc.LOGIN.test(name)) return fail(400, "login");
      if (acc.hasUser(db, name)) return fail(409, "exists");
      return invitePerson(name);
    },
    async "user-reset"(body, { login }) {
      const name = acc.normalizeLogin(body.login);
      if (name === login) return fail(400, "self");
      if (!acc.hasUser(db, name)) return fail(404, "not_found");
      return invitePerson(name);
    },
    "user-remove": (body, { login }) => {
      const name = acc.normalizeLogin(body.login);
      if (name === login) return fail(400, "self");
      return acc.removeUser(db, name) ? ok() : fail(404, "not_found");
    },
    "vault-create": ({ name }) => {
      if (!VAULT_NAME.test(name ?? "")) return fail(400, "vault");
      if (state("").vaults.some((v) => v.name.toLowerCase() === name.toLowerCase())) return fail(409, "exists");
      db.prepare("INSERT INTO vaults(name,created_at) VALUES(?,?)").run(name, Date.now());
      return ok();
    },
    // Only an empty vault can go: this screen never deletes notes.
    "vault-delete": ({ name }) => {
      if (fileCount(name) > 0 || Object.values(loadTokens(tokensFile)).some((v) => (v.tenant ?? v.vault) === name)) return fail(409, "not_empty");
      db.prepare("DELETE FROM invites WHERE tenant=?").run(name);
      db.prepare("DELETE FROM vaults WHERE name=?").run(name);
      return ok();
    },
    invite: ({ vault, name, days = DEFAULT_DAYS }) => {
      if (!VAULT_NAME.test(vault ?? "")) return fail(400, "vault");
      if (!label(name)) return fail(400, "name");
      if (!validDays(days)) return fail(400, "days");
      if (!publicUrl) return fail(400, "public_url");
      const code = createInvite(db, { tenant: vault, name: label(name), days: validDays(days) });
      return ok({ code, url: `${publicUrl}/entrar/${code}` });
    },
    "invite-edit": ({ code, name, days }) => {
      if (!label(name)) return fail(400, "name");
      if (days !== undefined && days !== "" && !validDays(days)) return fail(400, "days");
      return updateInvite(db, code, { name: label(name), days: days ? validDays(days) : null }) ? ok() : fail(404, "not_found");
    },
    "invite-delete": ({ code }) => (deleteInvite(db, code) ? ok() : fail(404, "not_found")),
    "invite-clean": ({ vault }) => ok({ removed: cleanInvites(db, String(vault ?? "")) }),
    rename: ({ id, name }) => {
      if (!label(name)) return fail(400, "name");
      const tokens = loadTokens(tokensFile), token = tokenById(tokens, id);
      if (!token) return fail(404, "not_found");
      tokens[token].name = label(name);
      saveTokens(tokensFile, tokens);
      return ok();
    },
    revoke: ({ id }) => {
      const tokens = loadTokens(tokensFile), token = tokenById(tokens, id);
      if (!token) return fail(404, "not_found");
      // Keep the vault listed even when its last device goes.
      db.prepare("INSERT OR IGNORE INTO vaults(name,created_at) VALUES(?,?)").run(tokens[token].tenant ?? tokens[token].vault, Date.now());
      delete tokens[token];
      saveTokens(tokensFile, tokens);
      // A used invitation could hand the same token out again for a few minutes.
      db.prepare("UPDATE invites SET token=NULL, redeemed_at=1 WHERE token=?").run(token);
      db.prepare("DELETE FROM access_seen WHERE id=?").run(id);
      onRevoke();
      return ok();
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
        "content-security-policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
        "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff",
      });
      res.end(renderAdminPage({ nonce }));
      return true;
    }
    const action = url.pathname.slice("/admin/api/".length);
    if (req.method === "GET" && action === "status") { send(res, 200, { setup: acc.countUsers(db) === 0 }); return true; }

    let body = {};
    if (req.method === "POST") {
      try { body = JSON.parse((await readBody(req)).toString("utf8")) ?? {}; } catch { send(res, 400, { error: "body" }); return true; }
    }
    if (req.method === "POST" && Object.hasOwn(open, action)) {
      const ip = ipOf(req);
      if (locked(ip)) send(res, 429, { error: "too_many" });
      else send(res, ...(await open[action](body, ip)));
      return true;
    }
    const header = req.headers.authorization ?? "";
    const token = header.startsWith("Session ") ? header.slice(8) : "";
    const login = token && acc.sessionLogin(db, token);
    if (!login) { send(res, 401, { error: "session" }); return true; }
    // With a temporary password, the only way forward is choosing a new one.
    if (acc.mustChange(db, login) && action !== "password" && action !== "logout") { send(res, 403, { error: "must_change" }); return true; }
    if (req.method === "GET" && action === "state") { send(res, 200, state(login)); return true; }
    if (req.method === "POST" && Object.hasOwn(actions, action)) { send(res, ...(await actions[action](body, { login, token }))); return true; }
    send(res, 404, { error: "not_found" });
    return true;
  };
}
