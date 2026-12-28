// Servidor TandemSync (sincronização do Obsidian): consultas (/v1/q), anexos (/v1/blobs) e WebSocket (/v1/ws).
// SQLite nativo do Node (node:sqlite), sem dependências nativas. Isolamento por token: cada token
// pertence a um "tenant" e nada fora dele é visível.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";
import qrcode from "qrcode-generator";
import { WebSocketServer } from "ws";
import { loadTokens } from "./tokens.mjs";
import { initInvites, inviteState, redeemInvite, purgeInvites } from "./invites.mjs";
import { renderInvitePage } from "./invite-page.mjs";
import { makeZip } from "./zip.mjs";
import { createAdmin } from "./admin-api.mjs";
import { initAccounts, touchAccess, noteDevice } from "./accounts.mjs";
import { initRoles, deviceRole, roleOf } from "./roles.mjs";
import { createMcp } from "./mcp.mjs";

const DATA = process.env.DATA_DIR ?? "./data";
const PORT = Number(process.env.PORT ?? 8080);
const TOKENS_FILE = process.env.TOKENS_FILE ?? path.join(DATA, "tokens.json"); // { "<token>": { "tenant": "id", "name": "Maria" } }
const PUBLIC_URL = (process.env.PUBLIC_URL ?? "").replace(/\/+$/, "");
const PLUGIN_DIR = process.env.PLUGIN_DIR ?? ""; // pasta com main.js, manifest.json e styles.css (opcional)
const BRAT_REPO = process.env.BRAT_REPO ?? "";   // ex.: usuario/tandemsync, para instalar pelo BRAT
const PLUGIN_FILES = { "main.js": "text/javascript", "manifest.json": "application/json", "styles.css": "text/css" };
const MCP_ENABLED = process.env.MCP_ENABLED === "1";
const MCP_TOKENS_FILE = process.env.MCP_TOKENS_FILE ?? path.join(DATA, "mcp-tokens.json");
const MAX_VERSIONS = 50;
const SNAPSHOT_EVERY_MS = 10 * 60 * 1000;
const MAX_BODY = 64 * 1024 * 1024;

fs.mkdirSync(path.join(DATA, "blobs"), { recursive: true });
const db = new DatabaseSync(path.join(DATA, "sync.db"));
db.exec(`
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS vault_files (
  tenant TEXT NOT NULL, id TEXT NOT NULL, vault_id TEXT NOT NULL, path TEXT NOT NULL, content TEXT, storage_path TEXT,
  is_binary INTEGER DEFAULT 0, frontmatter TEXT, tags TEXT, mtime INTEGER NOT NULL DEFAULT 0, ctime INTEGER NOT NULL DEFAULT 0,
  size INTEGER NOT NULL DEFAULT 0, deleted INTEGER DEFAULT 0, updated_at INTEGER NOT NULL, user_id TEXT,
  platform TEXT DEFAULT 'all', device_id TEXT, device_name TEXT, PRIMARY KEY (tenant, id));
CREATE INDEX IF NOT EXISTS vf_updated ON vault_files(tenant, vault_id, updated_at);
CREATE TABLE IF NOT EXISTS vault_file_versions (
  tenant TEXT NOT NULL, id INTEGER PRIMARY KEY AUTOINCREMENT, file_id TEXT NOT NULL, vault_id TEXT NOT NULL, path TEXT NOT NULL,
  content TEXT, size INTEGER, device_name TEXT, user_id TEXT, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS vfv_file ON vault_file_versions(tenant, file_id, created_at DESC);
`);
initInvites(db);
initAccounts(db);
initRoles(db);

const TABLES = {
  vault_files: {
    cols: ["id", "vault_id", "path", "content", "storage_path", "is_binary", "frontmatter", "tags", "mtime", "ctime", "size", "deleted", "updated_at", "user_id", "platform", "device_id", "device_name"],
    bool: ["is_binary", "deleted"], json: ["frontmatter", "tags"], time: ["updated_at"], pk: "id",
  },
  vault_file_versions: {
    cols: ["id", "file_id", "vault_id", "path", "content", "size", "device_name", "user_id", "created_at"],
    bool: [], json: [], time: ["created_at"], pk: "id",
  },
};

// Tempo: guardado em microssegundos (inteiro, sempre crescente), exposto como ISO com 6 casas.
let lastStamp = 0;
const stamp = () => (lastStamp = Math.max(Date.now() * 1000, lastStamp + 1));
const isoFromUs = (us) => new Date(Math.floor(us / 1000)).toISOString().slice(0, 23) + String(us % 1000).padStart(3, "0") + "Z";
const usFromIso = (s) => {
  const m = /^(.*?\.\d{3})(\d{0,3})/.exec(String(s));
  if (!m) { const t = Date.parse(s); return Number.isNaN(t) ? 0 : t * 1000; }
  return Date.parse(m[1] + "Z") * 1000 + Number(m[2].padEnd(3, "0"));
};

const toDb = (T, col, v) => {
  if (v === undefined) return null;
  if (T.bool.includes(col)) return v ? 1 : 0;
  if (T.json.includes(col)) return v == null ? null : JSON.stringify(v);
  if (T.time.includes(col)) return typeof v === "string" ? usFromIso(v) : v;
  return v;
};
const fromDb = (T, row, cols) => {
  const out = {};
  for (const c of cols) {
    const v = row[c];
    out[c] = T.bool.includes(c) ? !!v : T.json.includes(c) ? (v ? JSON.parse(v) : null) : T.time.includes(c) ? isoFromUs(v) : v;
  }
  return out;
};

class QueryError extends Error { constructor(message, code) { super(message); this.code = code; } }

function whereOf(T, tenant, filters = []) {
  const parts = ["tenant=?"]; const args = [tenant];
  for (const f of filters) {
    if (!T.cols.includes(f.c)) throw new QueryError(`coluna desconhecida: ${f.c}`, "PGRST204");
    if (f.o === "eq") { parts.push(`${f.c}=?`); args.push(toDb(T, f.c, f.v)); }
    else if (f.o === "gte") { parts.push(`${f.c}>=?`); args.push(toDb(T, f.c, f.v)); }
    else if (f.o === "in") { if (!f.v.length) { parts.push("0"); continue; } parts.push(`${f.c} IN (${f.v.map(() => "?").join(",")})`); args.push(...f.v.map((x) => toDb(T, f.c, x))); }
    else if (f.o === "notnull") parts.push(`${f.c} IS NOT NULL`);
    else throw new QueryError(`filtro desconhecido: ${f.o}`, "PGRST100");
  }
  return { sql: parts.join(" AND "), args };
}

const topics = new Map();
const join = (key, ws) => { (topics.get(key) ?? topics.set(key, new Set()).get(key)).add(ws); };
const leave = (key, ws) => { const s = topics.get(key); if (s) { s.delete(ws); if (!s.size) topics.delete(key); } };
function fanout(key, msg, except) {
  const data = JSON.stringify(msg);
  for (const c of topics.get(key) ?? []) if (c !== except && c.readyState === 1) c.send(data);
}
function sendPresence(key) {
  const peers = {};
  for (const c of topics.get(key) ?? []) if (c.meta) peers[c.peerKey] = c.meta;
  fanout(key, { t: "presence", peers });
}

function snapshotPrev(tenant, prev) {
  if (!prev || prev.is_binary || prev.deleted || prev.content == null) return;
  const last = db.prepare("SELECT created_at FROM vault_file_versions WHERE tenant=? AND file_id=? ORDER BY created_at DESC LIMIT 1").get(tenant, prev.id);
  const now = stamp();
  if (last && now - last.created_at < SNAPSHOT_EVERY_MS * 1000) return;
  db.prepare("INSERT INTO vault_file_versions(tenant,file_id,vault_id,path,content,size,device_name,user_id,created_at) VALUES(?,?,?,?,?,?,?,?,?)")
    .run(tenant, prev.id, prev.vault_id, prev.path, prev.content, prev.size, prev.device_name, prev.user_id, now);
  db.prepare("DELETE FROM vault_file_versions WHERE tenant=? AND file_id=? AND id NOT IN (SELECT id FROM vault_file_versions WHERE tenant=? AND file_id=? ORDER BY created_at DESC LIMIT ?)")
    .run(tenant, prev.id, tenant, prev.id, MAX_VERSIONS);
}

function emit(tenant, eventType, T, raw, old) {
  fanout(`${tenant}|vault`, eventType === "DELETE"
    ? { t: "change", eventType, old: { id: old.id } }
    : { t: "change", eventType, new: fromDb(T, raw, T.cols) });
}

function runQuery(tenant, q) {
  const T = TABLES[q.table];
  if (!T) throw new QueryError(`tabela desconhecida: ${q.table}`, "42P01");
  const cols = q.columns ? q.columns.split(",").map((c) => c.trim()) : T.cols;
  for (const c of cols) if (!T.cols.includes(c)) throw new QueryError(`coluna desconhecida: ${c}`, "PGRST204");
  const reply = (raws) => raws.map((r) => fromDb(T, r, cols));
  const clean = (vals) => {
    const o = {};
    for (const [k, v] of Object.entries(vals ?? {})) {
      if (!T.cols.includes(k)) { if (k === "user_id") continue; throw new QueryError(`coluna desconhecida: ${k}`, "PGRST204"); }
      o[k] = v;
    }
    return o;
  };
  const isFiles = q.table === "vault_files";

  if (q.op === "select") {
    const w = whereOf(T, tenant, q.filters);
    let sql = `SELECT * FROM ${q.table} WHERE ${w.sql}`;
    if (q.order?.length) sql += " ORDER BY " + q.order.map((o) => { if (!T.cols.includes(o.c)) throw new QueryError("ordem inválida", "PGRST100"); return `${o.c} ${o.asc === false ? "DESC" : "ASC"}`; }).join(",");
    const limit = q.range ? q.range[1] - q.range[0] + 1 : q.limit ?? -1;
    sql += ` LIMIT ${Number.isFinite(limit) ? limit : -1} OFFSET ${q.range ? Number(q.range[0]) : 0}`;
    return reply(db.prepare(sql).all(...w.args));
  }

  if (q.op === "insert") {
    const rows = [].concat(q.values ?? []).map(clean);
    const out = [];
    for (const r of rows) {
      const v = { ...r, vault_id: r.vault_id }; if (!isFiles) v.created_at = stamp(); else v.updated_at = stamp();
      const names = Object.keys(v);
      const info = db.prepare(`INSERT INTO ${q.table}(tenant,${names.join(",")}) VALUES(?,${names.map(() => "?").join(",")})`).run(tenant, ...names.map((n) => toDb(T, n, v[n])));
      const raw = db.prepare(`SELECT * FROM ${q.table} WHERE tenant=? AND rowid=?`).get(tenant, info.lastInsertRowid);
      out.push(raw); if (isFiles) emit(tenant, "INSERT", T, raw);
    }
    return reply(out);
  }

  if (!isFiles && q.op !== "delete") throw new QueryError("operação não permitida", "PGRST100");

  if (q.op === "update") {
    const w = whereOf(T, tenant, q.filters);
    const fields = clean(q.values); delete fields.id; fields.updated_at = stamp();
    const targets = db.prepare(`SELECT * FROM vault_files WHERE ${w.sql}`).all(...w.args);
    const out = [];
    for (const prev of targets) {
      snapshotPrev(tenant, prev);
      const names = Object.keys(fields);
      db.prepare(`UPDATE vault_files SET ${names.map((n) => `${n}=?`).join(",")} WHERE tenant=? AND id=?`).run(...names.map((n) => toDb(T, n, fields[n])), tenant, prev.id);
      const raw = db.prepare("SELECT * FROM vault_files WHERE tenant=? AND id=?").get(tenant, prev.id);
      out.push(raw); emit(tenant, "UPDATE", T, raw);
      fields.updated_at = stamp();
    }
    return reply(out);
  }

  if (q.op === "upsert") {
    const out = [];
    for (const r of [].concat(q.values ?? []).map(clean)) {
      if (!r.id) throw new QueryError("id obrigatório", "PGRST100");
      const prev = db.prepare("SELECT * FROM vault_files WHERE tenant=? AND id=?").get(tenant, r.id);
      if (prev && q.ignoreDuplicates) continue;
      const v = { ...r, updated_at: stamp() };
      const names = Object.keys(v);
      if (prev) {
        snapshotPrev(tenant, prev);
        const set = names.filter((n) => n !== "id");
        db.prepare(`UPDATE vault_files SET ${set.map((n) => `${n}=?`).join(",")} WHERE tenant=? AND id=?`).run(...set.map((n) => toDb(T, n, v[n])), tenant, r.id);
      } else {
        db.prepare(`INSERT INTO vault_files(tenant,${names.join(",")}) VALUES(?,${names.map(() => "?").join(",")})`).run(tenant, ...names.map((n) => toDb(T, n, v[n])));
      }
      const raw = db.prepare("SELECT * FROM vault_files WHERE tenant=? AND id=?").get(tenant, r.id);
      out.push(raw); emit(tenant, prev ? "UPDATE" : "INSERT", T, raw);
    }
    return reply(out);
  }

  if (q.op === "delete") {
    const w = whereOf(T, tenant, q.filters);
    const gone = db.prepare(`SELECT * FROM ${q.table} WHERE ${w.sql}`).all(...w.args);
    db.prepare(`DELETE FROM ${q.table} WHERE ${w.sql}`).run(...w.args);
    if (isFiles) for (const g of gone) emit(tenant, "DELETE", T, g, g);
    return reply(gone);
  }
  throw new QueryError(`operação desconhecida: ${q.op}`, "PGRST100");
}

const blobRoot = (tenant) => path.resolve(DATA, "blobs", tenant);
const blobPath = (tenant, key) => {
  const root = blobRoot(tenant), full = path.resolve(root, key);
  if (path.isAbsolute(key) || !full.startsWith(root + path.sep)) throw Object.assign(new Error("chave inválida"), { status: 400 });
  return full;
};
const readBody = (req) => new Promise((resolve, reject) => {
  const chunks = []; let n = 0;
  req.on("data", (c) => { n += c.length; if (n > MAX_BODY) { reject(Object.assign(new Error("corpo grande demais"), { status: 413 })); req.destroy(); } else chunks.push(c); });
  req.on("end", () => resolve(Buffer.concat(chunks)));
  req.on("error", reject);
});
const json = (res, status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
function tokenOf(req, url) {
  const h = req.headers.authorization;
  return h?.startsWith("Bearer ") ? h.slice(7) : url.searchParams.get("token");
}
function authenticate(req, url) {
  const tok = tokenOf(req, url);
  const who = tok && loadTokens(TOKENS_FILE)[tok];
  if (!who) return null;
  const tenant = who.tenant ?? who.vault;
  const role = deviceRole(db, tenant, who.user);
  if (!role) return null; // its account is no longer in this vault
  touchAccess(db, tok);
  return { tenant, name: who.name ?? "dispositivo", token: tok, role };
}

// ---- páginas e rotas públicas (convite e download do plugin), sem token ----
const attempts = new Map(); // ip -> { n, since }
function tooMany(req) {
  const ip = String(req.headers["x-forwarded-for"] ?? req.socket.remoteAddress ?? "?").split(",")[0].trim();
  const now = Date.now(), a = attempts.get(ip);
  if (!a || now - a.since > 10 * 60 * 1000) { attempts.set(ip, { n: 1, since: now }); return false; }
  return ++a.n > 30;
}
const noStore = { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer" };
const link = (token) => `obsidian://tandemsync?${new URLSearchParams({ server: PUBLIC_URL, token })}`;

async function handlePublic(req, res, url) {
  const parts = url.pathname.split("/").filter(Boolean);

  if (parts[0] === "baixar" && parts.length === 2 && req.method === "GET") {
    const name = decodeURIComponent(parts[1]);
    if (name === "tandemsync.zip" && PLUGIN_DIR) {
      const entries = Object.keys(PLUGIN_FILES).filter((f) => fs.existsSync(path.join(PLUGIN_DIR, f)))
        .map((f) => ({ name: `tandemsync/${f}`, data: fs.readFileSync(path.join(PLUGIN_DIR, f)) }));
      if (entries.length !== Object.keys(PLUGIN_FILES).length) { json(res, 404, { error: "não encontrado" }); return true; }
      res.writeHead(200, { "content-type": "application/zip", "content-disposition": 'attachment; filename="tandemsync.zip"', "cache-control": "no-cache" });
      res.end(makeZip(entries)); return true;
    }
    const file = PLUGIN_DIR && PLUGIN_FILES[name] ? path.join(PLUGIN_DIR, name) : "";
    if (!file || !fs.existsSync(file)) { json(res, 404, { error: "não encontrado" }); return true; }
    res.writeHead(200, { "content-type": PLUGIN_FILES[name], "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-cache" });
    fs.createReadStream(file).pipe(res); return true;
  }

  if (parts[0] === "entrar" && parts.length >= 2 && req.method === "GET") {
    if (tooMany(req)) { json(res, 429, { error: "muitas tentativas, aguarde alguns minutos" }); return true; }
    const code = decodeURIComponent(parts[1]);
    if (parts[2] === "qr.svg") {
      if (inviteState(db, code).state !== "valid") { json(res, 404, { error: "não encontrado" }); return true; }
      const qr = qrcode(0, "M"); qr.addData(`${PUBLIC_URL || `http://${req.headers.host}`}/entrar/${encodeURIComponent(code)}`); qr.make();
      res.writeHead(200, { "content-type": "image/svg+xml", ...noStore }); res.end(qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true })); return true;
    }
    purgeInvites(db);
    const { state, row } = inviteState(db, code);
    const nonce = crypto.randomBytes(16).toString("base64");
    const csp = `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
    const mode = process.env.INSTALL_MODE ?? (BRAT_REPO ? "brat" : PLUGIN_DIR ? "manual" : "store");
    const html = renderInvitePage({ code, state, invite: row, nonce, config: { mode, bratRepo: BRAT_REPO, downloads: Boolean(PLUGIN_DIR) } });
    res.writeHead(state === "valid" ? 200 : 410, { "content-type": "text/html; charset=utf-8", "content-security-policy": csp, ...noStore });
    res.end(html); return true;
  }

  if (parts[0] === "v1" && parts[1] === "invite" && parts[2] === "redeem" && req.method === "POST") {
    if (tooMany(req)) { json(res, 429, { error: "muitas tentativas, aguarde alguns minutos" }); return true; }
    if (!PUBLIC_URL) { json(res, 500, { error: "servidor sem PUBLIC_URL configurado" }); return true; }
    let code = ""; try { code = JSON.parse((await readBody(req)).toString("utf8")).code; } catch { /* corpo inválido */ }
    const r = redeemInvite(db, code, { tokensFile: TOKENS_FILE });
    if (!r.ok) { const m = { used: "convite já usado", expired: "convite expirado", invalid: "convite inválido" }; json(res, 410, { error: m[r.reason] ?? "convite inválido" }); return true; }
    res.writeHead(200, { "content-type": "application/json", ...noStore });
    res.end(JSON.stringify({ link: link(r.token), name: r.name, vault: r.tenant })); return true;
  }
  return false;
}

const handleAdmin = createAdmin({ mcpEnabled: MCP_ENABLED, mcpFile: MCP_TOKENS_FILE,
  db, tokensFile: TOKENS_FILE, publicUrl: PUBLIC_URL, password: process.env.ADMIN_PASSWORD ?? "", readBody,
  onRevoke: () => dropRevoked(),
  isOnline: (token) => [...topics.values()].some((set) => [...set].some((c) => c.token === token)),
});

// A live connection is only checked when it opens, so close the ones whose access is gone.
function dropRevoked() {
  const tokens = loadTokens(TOKENS_FILE);
  for (const set of topics.values()) for (const c of set) {
    const who = Object.hasOwn(tokens, c.token) && tokens[c.token];
    // Gone, or its permission changed: close it and let it reconnect with the current one.
    if (!who || deviceRole(db, who.tenant ?? who.vault, who.user) !== c.role) c.terminate();
  }
}

const mcp = MCP_ENABLED
  ? createMcp({ db, tokensFile: MCP_TOKENS_FILE,
      // Same path as a plugin insert, so connected devices are told at once.
      insertNote: (tenant, values) => runQuery(tenant, { op: "insert", table: "vault_files", values }),
      // A connection made on the management screen lasts while its author runs the vault.
      canUse: (grant) => !grant.user || roleOf(db, grant.tenant, grant.user) === "admin",
      seen: (token) => touchAccess(db, token) })
  : null;

async function handle(req, res) {
  const url = new URL(req.url, "http://x");
  // AI access, off by default. Before the CORS headers: no browser page needs it.
  if (mcp && url.pathname === "/mcp") return mcp(req, res);
  // Before the CORS headers: the management screen is same-origin only.
  if (await handleAdmin(req, res, url)) return;
  // O Obsidian roda como navegador: precisa de CORS para falar com o servidor.
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-headers", "authorization, content-type");
  res.setHeader("access-control-allow-methods", "GET, POST, PUT, DELETE, OPTIONS");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  if (await handlePublic(req, res, url)) return;
  if (url.pathname === "/health") return json(res, 200, { ok: true });
  const who = authenticate(req, url);
  if (!who) return json(res, 401, { error: "não autorizado" });
  const { tenant } = who;
  const readOnly = who.role === "reader";
  const denied = () => json(res, 403, { error: "somente leitura" });
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0] !== "v1") return json(res, 404, { error: "não encontrado" });

  if (parts[1] === "whoami") return json(res, 200, { tenant, name: who.name, ...(readOnly ? { readOnly } : {}) });
  if (parts[1] === "q" && req.method === "POST") {
    try {
      const query = JSON.parse((await readBody(req)).toString("utf8"));
      if (readOnly && query.op !== "select") return json(res, 200, { data: null, error: { message: "read only", code: "READONLY" } });
      return json(res, 200, { data: runQuery(tenant, query), error: null });
    }
    catch (e) { if (e instanceof QueryError || e.code?.startsWith?.("ERR_SQLITE")) return json(res, 200, { data: null, error: { message: e.message, code: e.code ?? "SQLITE" } }); throw e; }
  }
  if (parts[1] === "blobs") {
    const key = parts.slice(2).map(decodeURIComponent).join("/");
    if (req.method === "GET" && url.searchParams.has("list")) {
      const dir = blobPath(tenant, key || ".");
      const names = fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isFile()).map((d) => d.name) : [];
      return json(res, 200, { names });
    }
    // A reader may only send its own device card.
    const card = /(^|\/)\.tandemsync-devices\/[^/]+\.json$/.test(key);
    if (readOnly && req.method !== "GET" && !(req.method === "PUT" && card)) return denied();
    if (req.method === "POST" && key === "move") {
      const { from, to } = JSON.parse((await readBody(req)).toString("utf8"));
      const dst = blobPath(tenant, to), src = blobPath(tenant, from);
      if (!fs.existsSync(src)) return json(res, 404, { error: "não encontrado" });
      fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.renameSync(src, dst); return json(res, 200, { ok: true });
    }
    if (req.method === "POST" && key === "remove") {
      for (const k of JSON.parse((await readBody(req)).toString("utf8")).keys) fs.rmSync(blobPath(tenant, k), { force: true });
      return json(res, 200, { ok: true });
    }
    if (key) {
      const file = blobPath(tenant, key);
      if (req.method === "PUT") { fs.mkdirSync(path.dirname(file), { recursive: true }); const body = await readBody(req); fs.writeFileSync(file, body); if (card) noteDevice(db, who.token, body); return json(res, 200, { ok: true }); }
      if (req.method === "GET") { if (!fs.existsSync(file)) return json(res, 404, { error: "não encontrado" }); res.writeHead(200, { "content-type": "application/octet-stream" }); return fs.createReadStream(file).pipe(res); }
    }
  }
  return json(res, 404, { error: "não encontrado" });
}

export function createServer() {
  const server = http.createServer((req, res) => handle(req, res).catch((e) => json(res, e.status ?? 500, { error: String(e.message ?? e) })));
  const wss = new WebSocketServer({ noServer: true });
  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url, "http://x");
    const who = url.pathname === "/v1/ws" && authenticate(req, url);
    if (!who) { socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n"); return socket.destroy(); }
    wss.handleUpgrade(req, socket, head, (ws) => {
      const key = `${who.tenant}|${url.searchParams.get("topic") ?? "vault"}`;
      ws.peerKey = url.searchParams.get("peer") ?? Math.random().toString(36).slice(2);
      ws.isAlive = true; ws.on("pong", () => (ws.isAlive = true));
      ws.token = who.token;
      ws.role = who.role;
      join(key, ws);
      ws.on("message", (raw) => {
        let m; try { m = JSON.parse(raw.toString()); } catch { return; }
        if (m.t === "bc" && ws.role === "reader") return;
        if (m.t === "bc") fanout(key, { t: "bc", payload: m.payload }, ws);
        else if (m.t === "track") { ws.meta = m.meta; sendPresence(key); }
        else if (m.t === "untrack") { ws.meta = undefined; sendPresence(key); }
      });
      ws.on("close", () => { leave(key, ws); if (ws.meta) sendPresence(key); });
      ws.send(JSON.stringify({ t: "ready" }));
    });
  });
  const beat = setInterval(() => { dropRevoked(); for (const set of topics.values()) for (const c of set) { if (!c.isAlive) c.terminate(); else { c.isAlive = false; c.ping(); } } }, 30000);
  beat.unref(); server.on("close", () => clearInterval(beat));
  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createServer().listen(PORT, () => console.log(`TandemSync ouvindo na porta ${PORT}, dados em ${DATA}`));
}
