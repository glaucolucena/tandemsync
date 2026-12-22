// Accounts of the management screen, their sessions, and what each access last reported.
import crypto from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(crypto.scrypt);
export const SESSION_MS = 12 * 60 * 60 * 1000;
export const LOGIN = /^(?=.{6,100}$)[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;
export const MIN_LOGIN_PASSWORD = 10;
const SEEN_EVERY_MS = 60 * 1000;

const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
/** Public id of an access: identifies it without revealing the token. */
export const accessId = (token) => sha(token).slice(0, 16);
export const normalizeLogin = (s) => String(s ?? "").trim().toLowerCase();

export function initAccounts(db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS users (login TEXT PRIMARY KEY, salt TEXT NOT NULL, hash TEXT NOT NULL, must_change INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, login TEXT NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS vaults (name TEXT PRIMARY KEY, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS access_seen (id TEXT PRIMARY KEY, seen INTEGER NOT NULL, device TEXT, version TEXT);`);
}

const derive = async (password, salt) => (await scrypt(String(password), salt, 64)).toString("hex");

export const countUsers = (db) => db.prepare("SELECT COUNT(*) n FROM users").get().n;
export const listUsers = (db) => db.prepare("SELECT login FROM users ORDER BY login").all().map((r) => r.login);
export const hasUser = (db, login) => Boolean(db.prepare("SELECT 1 FROM users WHERE login=?").get(login));

const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789"; // no l/1/o/0
export const temporaryPassword = () => Array.from({ length: 14 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join("");
export const mustChange = (db, login) => Boolean(db.prepare("SELECT must_change FROM users WHERE login=?").get(login)?.must_change);

/** temporary: the person has to choose another password before doing anything else. */
export async function setPassword(db, login, password, { temporary = false } = {}) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = await derive(password, salt);
  db.prepare("INSERT INTO users(login,salt,hash,must_change,created_at) VALUES(?,?,?,?,?) ON CONFLICT(login) DO UPDATE SET salt=excluded.salt, hash=excluded.hash, must_change=excluded.must_change")
    .run(login, salt, hash, temporary ? 1 : 0, Date.now());
  db.prepare("DELETE FROM sessions WHERE login=?").run(login);
}

export async function checkPassword(db, login, password) {
  const row = db.prepare("SELECT salt, hash FROM users WHERE login=?").get(login);
  // Same work for an unknown login, so timing doesn't tell which logins exist.
  const hash = await derive(password, row?.salt ?? "no-such-user");
  return Boolean(row) && crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(row.hash, "hex"));
}

export function removeUser(db, login) {
  db.prepare("DELETE FROM sessions WHERE login=?").run(login);
  return db.prepare("DELETE FROM users WHERE login=?").run(login).changes > 0;
}

export function openSession(db, login, now = Date.now()) {
  db.prepare("DELETE FROM sessions WHERE expires_at<?").run(now);
  const token = crypto.randomBytes(32).toString("hex");
  db.prepare("INSERT INTO sessions(id,login,expires_at) VALUES(?,?,?)").run(sha(token), login, now + SESSION_MS);
  return token;
}
export const sessionLogin = (db, token, now = Date.now()) =>
  db.prepare("SELECT login FROM sessions WHERE id=? AND expires_at>=?").get(sha(token), now)?.login ?? null;
export const closeSession = (db, token) => db.prepare("DELETE FROM sessions WHERE id=?").run(sha(token));

const written = new Map(); // access id -> last write, to spare the database
export function touchAccess(db, token, now = Date.now()) {
  const id = accessId(token);
  if (now - (written.get(id) ?? 0) < SEEN_EVERY_MS) return;
  written.set(id, now);
  db.prepare("INSERT INTO access_seen(id,seen) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET seen=excluded.seen").run(id, now);
}
/** The plugin uploads a small card about its device; keep it next to the access that sent it. */
export function noteDevice(db, token, body) {
  let card;
  try { card = JSON.parse(body.toString("utf8")); } catch { return; }
  db.prepare("INSERT INTO access_seen(id,seen,device,version) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET seen=excluded.seen, device=excluded.device, version=excluded.version")
    .run(accessId(token), Date.now(), String(card?.name ?? "").slice(0, 60), String(card?.version ?? "").slice(0, 20));
}
