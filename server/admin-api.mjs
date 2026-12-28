// Web management screen (/admin): accounts, vaults, members, devices and invitations.
// Off unless ADMIN_PASSWORD is set. That value is the setup key: it is the
// temporary password of the first account and recovers a forgotten one. No cookies:
// the session travels in a header sent only by the page's own script.
import crypto from "node:crypto";
import { loadTokens, saveTokens } from "./tokens.mjs";
import { createInvite, listInvites, inviteState, updateInvite, deleteInvite, cleanInvites, DEFAULT_DAYS } from "./invites.mjs";
import * as acc from "./accounts.mjs";
import * as roles from "./roles.mjs";
import { hashToken, loadMcpTokens, makeGrant, newToken, saveMcpTokens } from "./mcp.mjs";
import { renderAdminPage } from "./admin-page.mjs";

export const MIN_PASSWORD = 12;
const MAX_FAILURES = 10;
const WINDOW_MS = 10 * 60 * 1000;
const VAULT_NAME = /^[A-Za-z0-9_-]{1,40}$/;

const fail = (status, error) => [status, { error }];
const ok = (body = { ok: true }) => [200, body];
const forbidden = () => fail(403, "forbidden");
const same = (a, b) => {
  const h = (s) => crypto.createHash("sha256").update(String(s)).digest();
  return crypto.timingSafeEqual(h(a), h(b));
};
const label = (v) => { const s = String(v ?? "").trim(); return s && s.length <= 60 ? s : null; };
const validDays = (v) => { const d = Number(v); return Number.isFinite(d) && d > 0 && d <= 90 ? d : null; };
const tenantOf = (v) => v.tenant ?? v.vault;

export function createAdmin({ db, tokensFile, publicUrl, password: setupKey, readBody, onRevoke, isOnline = () => false, mcpEnabled = false, mcpFile }) {
  const enabled = setupKey.length >= MIN_PASSWORD;
  if (setupKey && !enabled) console.warn(`ADMIN_PASSWORD ignored: use at least ${MIN_PASSWORD} characters`);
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
        roles.serverOwner(db);
        return signedIn(name);
      }
      if (!(await acc.checkPassword(db, name, body.password ?? ""))) { miss(ip); return fail(401, "credentials"); }
      return signedIn(name);
    },
  };

  /** A new temporary password, shown once to whoever asked for it. */
  async function temporaryFor(name) {
    const password = acc.temporaryPassword();
    await acc.setPassword(db, name, password, { temporary: true });
    return password;
  }

  const fileCount = (vault) => db.prepare("SELECT COUNT(*) n FROM vault_files WHERE tenant=? AND deleted=0").get(vault).n;
  function vaultNames() {
    const names = new Set([
      ...db.prepare("SELECT name FROM vaults").all().map((r) => r.name),
      ...db.prepare("SELECT DISTINCT tenant n FROM vault_files").all().map((r) => r.n),
      ...db.prepare("SELECT DISTINCT tenant n FROM invites").all().map((r) => r.n),
      ...Object.values(loadTokens(tokensFile)).map(tenantOf),
    ]);
    return [...names].sort((a, b) => a.localeCompare(b));
  }

  const topFolders = (vault) => db.prepare("SELECT DISTINCT substr(path,1,instr(path,'/')-1) f FROM vault_files WHERE tenant=? AND deleted=0 AND instr(path,'/')>0 ORDER BY f LIMIT 40")
    .all(vault).map((r) => r.f).filter((f) => !f.startsWith("."));
  function dropGrants(match) {
    const grants = loadMcpTokens(mcpFile);
    const ids = Object.keys(grants).filter((id) => match(grants[id], id));
    for (const id of ids) delete grants[id];
    if (ids.length) saveMcpTokens(mcpFile, grants);
  }

  // Only what this account may see. Members who aren't admins see their own devices and invitations.
  function state(login) {
    const seen = new Map(db.prepare("SELECT * FROM access_seen").all().map((r) => [r.id, r]));
    const tokens = Object.entries(loadTokens(tokensFile));
    const invites = listInvites(db);
    const owner = roles.serverOwner(db);
    const vaults = [];
    for (const name of vaultNames()) {
      const role = roles.roleOf(db, name, login);
      if (!role) continue;
      const { shared } = roles.vaultInfo(db, name);
      const mine = (user) => role === "admin" || user === login;
      const size = db.prepare("SELECT COUNT(*) n, SUM(size) b FROM vault_files WHERE tenant=? AND deleted=0").get(name);
      vaults.push({
        name, shared, role, files: size.n, bytes: size.b ?? 0,
        members: shared ? roles.membersOf(db, name) : [],
        ...(role === "admin" ? {
          folders: topFolders(name),
          ai: Object.entries(loadMcpTokens(mcpFile)).filter(([, g]) => g.tenant === name).map(([id, g]) => ({
            id, name: g.name, folders: g.folders, exclude: g.exclude ?? [], write: g.write ?? "", user: g.user ?? "",
            // access_seen is keyed by a hash of the token, which is not the hash kept here
            seen: seen.get(g.seenId)?.seen ?? 0,
            active: !g.user || roles.roleOf(db, name, g.user) === "admin",
          })),
        } : {}),
        accesses: tokens.filter(([, v]) => tenantOf(v) === name && mine(v.user)).map(([token, v]) => {
          const id = acc.accessId(token), s = seen.get(id);
          return { id, online: isOnline(token), name: v.name ?? "", user: v.user ?? "", seen: s?.seen ?? 0, device: s?.device ?? "", version: s?.version ?? "" };
        }),
        invites: invites.filter((i) => i.tenant === name && mine(i.user)).map((i) => ({
          code: i.code, name: i.name, user: i.user, status: i.status, expiresAt: i.expiresAt,
          url: i.status === "aberto" && publicUrl ? `${publicUrl}/entrar/${i.code}` : "",
        })),
      });
    }
    return { login, owner: login === owner, ownerLogin: owner, users: login === owner ? acc.listUsers(db) : [], publicUrl, mcpEnabled, vaults };
  }

  const admins = (vault) => roles.membersOf(db, vault).filter((m) => m.role === "admin").map((m) => m.login);
  const isAdmin = (vault, login) => roles.roleOf(db, vault, login) === "admin";

  function revokeWhere(match) {
    const tokens = loadTokens(tokensFile);
    let removed = 0;
    for (const [token, v] of Object.entries(tokens)) {
      if (!match(token, v)) continue;
      // Keep the vault listed even when its last device goes.
      roles.claimVault(db, tenantOf(v));
      delete tokens[token];
      // A used invitation could hand the same token out again for a few minutes.
      db.prepare("UPDATE invites SET token=NULL, redeemed_at=1 WHERE token=?").run(token);
      db.prepare("DELETE FROM access_seen WHERE id=?").run(acc.accessId(token));
      removed++;
    }
    if (removed) { saveTokens(tokensFile, tokens); onRevoke(); }
    return removed;
  }

  /** A device by its public id, if this account may touch it. */
  function deviceFor(id, login) {
    const tokens = loadTokens(tokensFile);
    const token = Object.keys(tokens).find((t) => acc.accessId(t) === id);
    if (!token) return null;
    const v = tokens[token];
    return isAdmin(tenantOf(v), login) || (v.user === login && roles.roleOf(db, tenantOf(v), login)) ? { tokens, token, vault: tenantOf(v) } : null;
  }
  function inviteFor(code, login) {
    const row = inviteState(db, code).row;
    if (!row) return null;
    return isAdmin(row.tenant, login) || (row.user === login && roles.roleOf(db, row.tenant, login)) ? row : null;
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

    // Accounts: only the server owner.
    async "user-add"(body, { login }) {
      if (login !== roles.serverOwner(db)) return forbidden();
      const name = acc.normalizeLogin(body.login);
      if (!acc.LOGIN.test(name)) return fail(400, "login");
      if (acc.hasUser(db, name)) return fail(409, "exists");
      return ok({ login: name, temporary: await temporaryFor(name) });
    },
    async "user-reset"(body, { login }) {
      if (login !== roles.serverOwner(db)) return forbidden();
      const name = acc.normalizeLogin(body.login);
      if (name === login) return fail(400, "self");
      if (!acc.hasUser(db, name)) return fail(404, "not_found");
      return ok({ login: name, temporary: await temporaryFor(name) });
    },
    // Their personal vaults stay on the server, visible to nobody, until the same e-mail is added again.
    "user-remove": (body, { login }) => {
      if (login !== roles.serverOwner(db)) return forbidden();
      const name = acc.normalizeLogin(body.login);
      if (name === login) return fail(400, "self");
      if (!acc.removeUser(db, name)) return fail(404, "not_found");
      for (const { vault } of db.prepare("SELECT vault FROM members WHERE login=?").all(name)) {
        db.prepare("DELETE FROM members WHERE vault=? AND login=?").run(vault, name);
        if (!admins(vault).length) roles.setMember(db, vault, login, "admin");
      }
      db.prepare("DELETE FROM invites WHERE user=?").run(name);
      dropGrants((g) => g.user === name);
      revokeWhere((_t, v) => v.user === name);
      return ok();
    },

    "vault-create": ({ name, shared }, { login }) => {
      if (!VAULT_NAME.test(name ?? "")) return fail(400, "vault");
      if (vaultNames().some((v) => v.toLowerCase() === name.toLowerCase())) return fail(409, "exists");
      roles.claimVault(db, name, login);
      if (shared === true || shared === "shared") {
        db.prepare("UPDATE vaults SET shared=1 WHERE name=?").run(name);
        roles.setMember(db, name, login, "admin");
      }
      return ok();
    },
    "vault-share": ({ name }, { login }) => {
      if (!isAdmin(name, login)) return forbidden();
      roles.claimVault(db, name, login);
      db.prepare("UPDATE vaults SET shared=1 WHERE name=?").run(name);
      roles.setMember(db, name, login, "admin");
      return ok();
    },
    // Back to personal only when nobody else is in it.
    "vault-unshare": ({ name }, { login }) => {
      if (!isAdmin(name, login)) return forbidden();
      if (roles.membersOf(db, name).some((m) => m.login !== login)) return fail(409, "members");
      db.prepare("UPDATE vaults SET shared=0, owner=? WHERE name=?").run(login, name);
      db.prepare("DELETE FROM members WHERE vault=?").run(name);
      return ok();
    },
    // Only an empty vault can go: this screen never deletes notes.
    "vault-delete": ({ name }, { login }) => {
      if (!isAdmin(name, login)) return forbidden();
      if (fileCount(name) > 0 || Object.values(loadTokens(tokensFile)).some((v) => tenantOf(v) === name)) return fail(409, "not_empty");
      db.prepare("DELETE FROM invites WHERE tenant=?").run(name);
      db.prepare("DELETE FROM members WHERE vault=?").run(name);
      db.prepare("DELETE FROM vaults WHERE name=?").run(name);
      // A new vault with the same name must not inherit them.
      dropGrants((g) => g.tenant === name);
      return ok();
    },

    async "member-add"(body, { login }) {
      const { vault, role } = body, name = acc.normalizeLogin(body.login);
      if (!isAdmin(vault, login) || !roles.vaultInfo(db, vault).shared) return forbidden();
      if (!acc.LOGIN.test(name)) return fail(400, "login");
      if (!roles.ROLES.includes(role)) return fail(400, "role");
      if (roles.roleOf(db, vault, name)) return fail(409, "exists");
      const temporary = acc.hasUser(db, name) ? undefined : await temporaryFor(name);
      roles.setMember(db, vault, name, role);
      return ok({ login: name, temporary });
    },
    "member-role": ({ vault, login: who, role }, { login }) => {
      if (!isAdmin(vault, login)) return forbidden();
      if (!roles.ROLES.includes(role)) return fail(400, "role");
      if (!roles.membersOf(db, vault).some((m) => m.login === who)) return fail(404, "not_found");
      if (role !== "admin" && admins(vault).join() === who) return fail(409, "last_admin");
      roles.setMember(db, vault, who, role);
      onRevoke(); // live connections pick the new role up when they reconnect
      return ok();
    },
    // An admin removes anyone; a member can leave. Their devices lose the vault with them.
    "member-remove": ({ vault, login: who }, { login }) => {
      if (who !== login && !isAdmin(vault, login)) return forbidden();
      if (!roles.membersOf(db, vault).some((m) => m.login === who)) return fail(404, "not_found");
      if (admins(vault).join() === who) return fail(409, "last_admin");
      revokeWhere((_t, v) => tenantOf(v) === vault && v.user === who);
      db.prepare("DELETE FROM invites WHERE tenant=? AND user=?").run(vault, who);
      db.prepare("DELETE FROM members WHERE vault=? AND login=?").run(vault, who);
      dropGrants((g) => g.tenant === vault && g.user === who);
      return ok();
    },

    invite: ({ vault, name, days = DEFAULT_DAYS, user }, { login }) => {
      if (!VAULT_NAME.test(vault ?? "")) return fail(400, "vault");
      const role = roles.roleOf(db, vault, login);
      if (!role) return forbidden();
      if (!label(name)) return fail(400, "name");
      if (!validDays(days)) return fail(400, "days");
      if (!publicUrl) return fail(400, "public_url");
      // Editors and readers only connect their own devices.
      const forUser = role === "admin" && user ? acc.normalizeLogin(user) : login;
      if (!roles.roleOf(db, vault, forUser)) return fail(400, "not_member");
      roles.claimVault(db, vault);
      const code = createInvite(db, { tenant: vault, name: label(name), days: validDays(days), user: forUser });
      return ok({ code, url: `${publicUrl}/entrar/${code}` });
    },
    "invite-edit": ({ code, name, days }, { login }) => {
      if (!inviteFor(code, login)) return forbidden();
      if (!label(name)) return fail(400, "name");
      if (days !== undefined && days !== "" && !validDays(days)) return fail(400, "days");
      return updateInvite(db, code, { name: label(name), days: days ? validDays(days) : null }) ? ok() : fail(404, "not_found");
    },
    "invite-delete": ({ code }, { login }) => (inviteFor(code, login) && deleteInvite(db, code) ? ok() : forbidden()),
    "invite-clean": ({ vault }, { login }) => (isAdmin(vault, login) ? ok({ removed: cleanInvites(db, vault) }) : forbidden()),
    rename: ({ id, name }, { login }) => {
      if (!label(name)) return fail(400, "name");
      const d = deviceFor(id, login);
      if (!d) return forbidden();
      d.tokens[d.token].name = label(name);
      saveTokens(tokensFile, d.tokens);
      return ok();
    },
    // Ties a device to a member, so its permission follows theirs.
    assign: ({ id, user }, { login }) => {
      const d = deviceFor(id, login);
      if (!d || !isAdmin(d.vault, login)) return forbidden();
      const who = acc.normalizeLogin(user);
      if (!roles.roleOf(db, d.vault, who)) return fail(400, "not_member");
      d.tokens[d.token].user = who;
      saveTokens(tokensFile, d.tokens);
      onRevoke();
      return ok();
    },
    "ai-create": ({ vault, name, folders, exclude, write }, { login }) => {
      if (!vaultNames().includes(vault) || !isAdmin(vault, login)) return forbidden();
      if (!mcpEnabled) return fail(400, "mcp_off");
      if (!publicUrl) return fail(400, "public_url");
      if (!label(name)) return fail(400, "name");
      const list = (v) => String(v ?? "").split(",");
      const { grant, error } = makeGrant({ tenant: vault, name: label(name), folders: list(folders), exclude: list(exclude), write, user: login });
      if (error) return fail(400, error);
      const grants = loadMcpTokens(mcpFile);
      if (Object.values(grants).some((g) => g.tenant === vault && g.name === grant.name)) return fail(409, "exists");
      const token = newToken();
      grants[hashToken(token)] = { ...grant, seenId: acc.accessId(token) };
      saveMcpTokens(mcpFile, grants);
      roles.claimVault(db, vault);
      // The only time the token leaves the server.
      return ok({ token, url: `${publicUrl}/mcp`, name: grant.name });
    },
    "ai-revoke": ({ vault, id }, { login }) => {
      if (!isAdmin(vault, login)) return forbidden();
      dropGrants((g, key) => key === id && g.tenant === vault);
      return ok();
    },
    revoke: ({ id }, { login }) => {
      if (!deviceFor(id, login)) return forbidden();
      revokeWhere((token) => acc.accessId(token) === id);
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
