import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { WebSocket } from "ws";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tandem-panel-"));
const KEY = "chave-de-teste-çã-123";
Object.assign(process.env, { DATA_DIR: dir, PUBLIC_URL: "https://sync.example.com", ADMIN_PASSWORD: KEY });
const { createServer } = await import("../server.mjs");
let server, base, session;
before(() => new Promise((r) => { server = createServer().listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); }));
after(() => { server.closeAllConnections?.(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const api = async (action, body, { s = session, ip = "10.0.0.1" } = {}) => {
  const res = await fetch(`${base}/admin/api/${action}`, {
    method: body ? "POST" : "GET",
    headers: { "x-forwarded-for": ip, ...(s ? { authorization: `Session ${s}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, ...(await res.json()) };
};
const vault = async (name) => (await api("state")).vaults.find((v) => v.name === name);

test("the page opens with a strict policy and nothing is readable before signing in", async () => {
  const res = await fetch(`${base}/admin`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-security-policy"), /script-src 'nonce-/);
  assert.equal(res.headers.get("access-control-allow-origin"), null);
  assert.equal((await api("state")).status, 401);
  // the page is built from a string, so a bad escape only shows up in the browser
  const script = (await (await fetch(`${base}/admin`)).text()).match(/<script[^>]*>([\s\S]*)<\/script>/)[1];
  assert.doesNotThrow(() => new Function(script));
});

test("first access: e-mail and the temporary password, then a new one before anything else", async () => {
  assert.equal((await api("status")).setup, true);
  assert.equal((await api("login", { login: "ana@example.com", password: "wrong" })).status, 401);
  assert.equal((await api("login", { login: "ana", password: KEY })).error, "login");
  const first = await api("login", { login: " Ana@Example.com ", password: KEY });
  assert.equal(first.mustChange, true);
  session = first.session;
  assert.equal((await api("state")).error, "must_change");
  assert.equal((await api("vault-create", { name: "x" })).status, 403);
  assert.equal((await api("password", { password: "curta" })).error, "short");
  assert.equal((await api("password", { password: KEY })).error, "same");
  const chosen = await api("password", { password: "uma-senha-boa" });
  assert.equal(chosen.mustChange, false);
  session = chosen.session;
  assert.equal((await api("state")).status, 200);
  assert.equal((await api("status")).setup, false);
  assert.equal((await api("login", { login: "eve@example.com", password: KEY }, { s: "" })).status, 401, "the key opens only the first account");
});

test("change and recover the password, add, reset and remove people", async () => {
  assert.equal((await api("password", { current: "nada", password: "nova-senha-boa" })).status, 403);
  const changed = await api("password", { current: "uma-senha-boa", password: "nova-senha-boa" });
  assert.equal((await api("state")).status, 401, "old sessions end with the password");
  session = changed.session;
  const added = await api("user-add", { login: "bia@example.com" });
  assert.equal(added.temporary.length, 14);
  const bia = await api("login", { login: "bia@example.com", password: added.temporary }, { s: "" });
  assert.equal(bia.mustChange, true);
  assert.equal((await api("user-add", { login: "x@example.com" }, { s: bia.session })).error, "must_change");
  const reset = await api("user-reset", { login: "bia@example.com" });
  assert.equal((await api("state", null, { s: bia.session })).status, 401);
  assert.notEqual(reset.temporary, added.temporary);
  assert.equal((await api("user-remove", { login: "ana@example.com" })).error, "self");
  assert.equal((await api("user-remove", { login: "bia@example.com" })).status, 200);
  session = (await api("recover", { key: KEY, login: "ana@example.com", password: "senha-recuperada" })).session;
  assert.equal((await api("state")).status, 200);
});

test("vault, invitation, device, rename and revoke, without ever exposing a token", async () => {
  assert.equal((await api("vault-create", { name: "team" })).status, 200);
  assert.equal((await api("vault-create", { name: "Team" })).status, 409);
  const created = await api("invite", { vault: "team", name: "Ana phone", days: 3 });
  assert.equal((await api("invite-edit", { code: created.code, name: "Ana tablet", days: 10 })).status, 200);
  const [invite] = (await vault("team")).invites;
  assert.equal(invite.name, "Ana tablet");
  assert.ok(invite.expiresAt - Date.now() > 9 * 86400000);

  const redeemed = await (await fetch(`${base}/v1/invite/redeem`, { method: "POST", body: JSON.stringify({ code: created.code }) })).json();
  const token = new URL(redeemed.link).searchParams.get("token");
  await fetch(`${base}/v1/blobs/b/team/team/.tandemsync-devices/1.json`, { method: "PUT", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ name: "Android", version: "0.1.4" }) });

  const ws = new WebSocket(`${base.replace("http", "ws")}/v1/ws?token=${token}`);
  await new Promise((r) => ws.once("message", r));
  const closed = new Promise((r) => ws.once("close", r));

  const state = await api("state");
  assert.ok(!JSON.stringify(state).includes(token), "state must not contain tokens");
  const [access] = state.vaults.find((v) => v.name === "team").accesses;
  assert.equal(access.version, "0.1.4");
  assert.equal(access.device, "Android");
  assert.ok(access.seen > 0);
  assert.equal((await api("vault-delete", { name: "team" })).status, 409);
  assert.equal((await api("rename", { id: access.id, name: "Ana new" })).status, 200);
  assert.equal((await vault("team")).accesses[0].name, "Ana new");

  assert.equal((await api("revoke", { id: access.id })).status, 200);
  await closed;
  assert.equal((await fetch(`${base}/v1/whoami`, { headers: { authorization: `Bearer ${token}` } })).status, 401);
  assert.equal((await fetch(`${base}/v1/invite/redeem`, { method: "POST", body: JSON.stringify({ code: created.code }) })).status, 410);
  assert.ok(await vault("team"), "the vault stays listed");
  assert.equal((await api("invite-clean", { vault: "team" })).removed, 1);
  assert.equal((await api("vault-delete", { name: "team" })).status, 200);
});

test("bad input is refused and guessing gets locked out", async () => {
  assert.equal((await api("vault-create", { name: "../x" })).status, 400);
  assert.equal((await api("invite", { vault: "team", name: "" })).status, 400);
  assert.equal((await api("invite", { vault: "team", name: "a", days: 500 })).status, 400);
  assert.equal((await api("constructor", {})).status, 404);
  const guess = (password, ip) => api("login", { login: "ana@example.com", password }, { s: "", ip });
  for (let i = 0; i < 10; i++) assert.equal((await guess("nope-nope-nope", "10.0.0.9")).status, 401);
  assert.equal((await guess("senha-recuperada", "10.0.0.9")).status, 429);
  assert.equal((await guess("senha-recuperada", "1.2.3.4, 10.0.0.9")).status, 429);
  assert.equal((await guess("senha-recuperada", "10.0.0.2")).status, 200);
});
