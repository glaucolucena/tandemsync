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
let server, base;
const people = {}; // login -> session
before(() => new Promise((r) => { server = createServer().listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); }));
after(() => { server.closeAllConnections?.(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const call = async (who, action, body, ip = "10.0.0.1") => {
  const session = people[who] ?? who;
  const res = await fetch(`${base}/admin/api/${action}`, {
    method: body ? "POST" : "GET",
    headers: { "x-forwarded-for": ip, ...(session ? { authorization: `Session ${session}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, ...(await res.json()) };
};
const vault = async (who, name) => (await call(who, "state")).vaults.find((v) => v.name === name);
const ana = "ana@example.com", bia = "bia@example.com", caio = "caio@example.com";

/** Signs in with a temporary password and chooses a real one. */
async function join(login, temporary) {
  const first = await call("", "login", { login, password: temporary });
  assert.equal(first.mustChange, true);
  people[login] = (await call(first.session, "password", { password: `senha-de-${login}` })).session;
}
const redeem = async (code) => {
  const r = await (await fetch(`${base}/v1/invite/redeem`, { method: "POST", body: JSON.stringify({ code }) })).json();
  return new URL(r.link).searchParams.get("token");
};
const device = (token, url, init = {}) => fetch(`${base}${url}`, { ...init, headers: { authorization: `Bearer ${token}` } });
const write = (token, vaultName, id) => device(token, "/v1/q", { method: "POST", body: JSON.stringify({ table: "vault_files", op: "upsert", values: { id, vault_id: vaultName, path: `${id}.md`, content: "x", size: 1 } }) }).then((r) => r.json());

test("the page opens with a strict policy, a valid script, and nothing readable before signing in", async () => {
  const res = await fetch(`${base}/admin`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-security-policy"), /script-src 'nonce-/);
  assert.equal(res.headers.get("access-control-allow-origin"), null);
  assert.equal((await call("", "state")).status, 401);
  // the page is built from a string, so a bad escape only shows up in the browser
  const script = (await res.text()).match(/<script[^>]*>([\s\S]*)<\/script>/)[1];
  assert.doesNotThrow(() => new Function(script));
});

test("first access: e-mail and the temporary password, then a new one before anything else", async () => {
  assert.equal((await call("", "status")).setup, true);
  assert.equal((await call("", "login", { login: ana, password: "wrong" })).status, 401);
  assert.equal((await call("", "login", { login: "ana", password: KEY })).error, "login");
  const first = await call("", "login", { login: " Ana@Example.com ", password: KEY });
  assert.equal((await call(first.session, "state")).error, "must_change");
  assert.equal((await call(first.session, "password", { password: KEY })).error, "same");
  people[ana] = (await call(first.session, "password", { password: "uma-senha-boa" })).session;
  assert.equal((await call(ana, "state")).owner, true);
  assert.equal((await call("", "login", { login: "eve@example.com", password: KEY })).status, 401);
});

test("a personal vault is only its owner's, even from the server owner", async () => {
  await join(bia, (await call(ana, "user-add", { login: bia })).temporary);
  assert.equal((await call(bia, "user-add", { login: "x@example.com" })).status, 403);
  assert.equal((await call(bia, "vault-create", { name: "diary" })).status, 200);
  assert.equal((await vault(bia, "diary")).shared, false);
  assert.equal(await vault(ana, "diary"), undefined);
  for (const [action, body] of [["invite", { vault: "diary", name: "spy" }], ["vault-share", { name: "diary" }], ["vault-delete", { name: "diary" }]])
    assert.equal((await call(ana, action, body)).status, 403, action);
  assert.equal((await call(bia, "member-add", { vault: "diary", login: ana, role: "reader" })).status, 403, "personal vaults have no members");
});

test("shared vault: admin, editor and reader", async () => {
  assert.equal((await call(ana, "vault-create", { name: "team", shared: "shared" })).status, 200);
  assert.equal((await call(ana, "member-add", { vault: "team", login: bia, role: "editor" })).temporary, undefined, "existing account keeps its password");
  const added = await call(ana, "member-add", { vault: "team", login: caio, role: "reader" });
  await join(caio, added.temporary);
  assert.equal((await call(ana, "member-role", { vault: "team", login: ana, role: "editor" })).error, "last_admin");
  assert.equal((await call(ana, "member-remove", { vault: "team", login: ana })).error, "last_admin");
  assert.equal((await call(bia, "member-add", { vault: "team", login: "z@example.com", role: "admin" })).status, 403);

  const editor = await redeem((await call(bia, "invite", { vault: "team", name: "Bia phone", user: ana })).code);
  const reader = await redeem((await call(caio, "invite", { vault: "team", name: "Caio phone" })).code);
  assert.equal((await vault(bia, "team")).accesses.length, 1, "members see their own devices only");
  assert.equal((await vault(bia, "team")).accesses[0].user, bia, "and can only invite for themselves");
  assert.equal((await vault(ana, "team")).accesses.length, 2);

  assert.equal((await write(editor, "team", "a")).error, null);
  assert.equal((await write(reader, "team", "b")).error.code, "READONLY");
  assert.equal((await (await device(reader, "/v1/whoami")).json()).readOnly, true);
  assert.equal((await device(reader, "/v1/blobs/team/x.png", { method: "PUT", body: "x" })).status, 403);
  assert.equal((await device(reader, "/v1/blobs/remove", { method: "POST", body: JSON.stringify({ keys: ["team/x.png"] }) })).status, 403);
  assert.equal((await device(reader, "/v1/blobs/b/team/team/.tandemsync-devices/1.json", { method: "PUT", body: JSON.stringify({ name: "Android", version: "0.2.0" }) })).status, 200);
  const select = await (await device(reader, "/v1/q", { method: "POST", body: JSON.stringify({ table: "vault_files", op: "select" }) })).json();
  assert.equal(select.data.length, 1);
  assert.ok(!JSON.stringify(await call(ana, "state")).includes(reader), "state never carries tokens");

  // the role follows the account, and a live connection is dropped when it changes
  const ws = new WebSocket(`${base.replace("http", "ws")}/v1/ws?token=${editor}`);
  await new Promise((r) => ws.once("message", r));
  const closed = new Promise((r) => ws.once("close", r));
  assert.deepEqual((await vault(ana, "team")).accesses.map((a) => a.online).sort(), [false, true], "only the connected device shows as online");
  assert.equal((await call(ana, "member-role", { vault: "team", login: bia, role: "reader" })).status, 200);
  await closed;
  assert.equal((await write(editor, "team", "c")).error.code, "READONLY");

  assert.equal((await call(ana, "member-remove", { vault: "team", login: caio })).status, 200);
  assert.equal((await device(reader, "/v1/whoami")).status, 401);
  assert.equal((await call(bia, "member-remove", { vault: "team", login: bia })).status, 200, "a member can leave");
  assert.equal(await vault(bia, "team"), undefined);
  assert.equal((await device(editor, "/v1/whoami")).status, 401);
});

test("devices, invitations, and vaults that existed before accounts", async () => {
  // made on the command line, with no account: personal, the server owner's
  const file = path.join(dir, "tokens.json");
  const tokens = JSON.parse(fs.readFileSync(file, "utf8"));
  tokens["l".repeat(48)] = { tenant: "old", name: "Old laptop" };
  fs.writeFileSync(file, JSON.stringify(tokens));
  assert.equal((await vault(ana, "old")).shared, false);
  assert.equal(await vault(bia, "old"), undefined);
  assert.equal((await write("l".repeat(48), "old", "n")).error, null);
  const [access] = (await vault(ana, "old")).accesses;
  assert.equal((await call(bia, "rename", { id: access.id, name: "mine" })).status, 403);
  assert.equal((await call(bia, "revoke", { id: access.id })).status, 403);
  assert.equal((await call(ana, "rename", { id: access.id, name: "New name" })).status, 200);
  assert.equal((await call(ana, "vault-share", { name: "old" })).status, 200);
  assert.equal((await call(ana, "member-add", { vault: "old", login: bia, role: "reader" })).status, 200);
  assert.equal((await call(ana, "assign", { id: access.id, user: bia })).status, 200);
  assert.equal((await write("l".repeat(48), "old", "m")).error.code, "READONLY");
  assert.equal((await call(ana, "vault-unshare", { name: "old" })).error, "members");
  assert.equal((await call(ana, "revoke", { id: access.id })).status, 200);

  const code = (await call(ana, "invite", { vault: "old", name: "x", days: 3 })).code;
  assert.equal((await call(bia, "invite-delete", { code })).status, 403);
  assert.equal((await call(ana, "invite-edit", { code, name: "y", days: 10 })).status, 200);
  assert.equal((await vault(ana, "old")).invites[0].name, "y");
  assert.equal((await call(ana, "invite-delete", { code })).status, 200);
});

test("removing an account keeps its personal vault closed to everyone else", async () => {
  assert.equal((await call(ana, "user-remove", { login: bia })).status, 200);
  assert.equal(await vault(ana, "diary"), undefined);
  assert.equal((await call(bia, "state")).status, 401);
});

test("bad input is refused and guessing gets locked out", async () => {
  assert.equal((await call(ana, "vault-create", { name: "../x" })).status, 400);
  assert.equal((await call(ana, "invite", { vault: "old", name: "" })).status, 400);
  assert.equal((await call(ana, "constructor", {})).status, 404);
  const guess = (password, ip) => call("", "login", { login: ana, password }, ip);
  for (let i = 0; i < 10; i++) assert.equal((await guess("nope-nope-nope", "10.0.0.9")).status, 401);
  assert.equal((await guess("uma-senha-boa", "10.0.0.9")).status, 429);
  assert.equal((await guess("uma-senha-boa", "1.2.3.4, 10.0.0.9")).status, 429);
  const recovered = await call("", "recover", { key: KEY, login: ana, password: "senha-recuperada" }, "10.0.0.2");
  assert.equal(recovered.status, 200);
});
