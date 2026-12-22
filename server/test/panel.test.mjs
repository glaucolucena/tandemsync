import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { WebSocket } from "ws";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tandem-panel-"));
const PASSWORD = "senha-de-teste-çã-123";
Object.assign(process.env, { DATA_DIR: dir, PUBLIC_URL: "https://sync.example.com", ADMIN_PASSWORD: PASSWORD });
const { createServer } = await import("../server.mjs");
let server, base;
before(() => new Promise((r) => { server = createServer().listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); }));
after(() => { server.closeAllConnections?.(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const header = (p) => `Admin ${Buffer.from(p, "utf8").toString("base64")}`;
const api = (action, body, password = PASSWORD, ip = "10.0.0.1") =>
  fetch(`${base}/admin/api/${action}`, {
    method: body ? "POST" : "GET",
    headers: { authorization: header(password), "x-forwarded-for": ip },
    body: body ? JSON.stringify(body) : undefined,
  });

test("the page opens with a strict policy and no data in it", async () => {
  const res = await fetch(`${base}/admin`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-security-policy"), /script-src 'nonce-/);
  assert.equal(res.headers.get("access-control-allow-origin"), null);
});

test("invite, redeem, list and revoke, without ever exposing a token", async () => {
  const created = await (await api("invite", { vault: "team", name: "Ana phone", days: 3 })).json();
  assert.match(created.url, /^https:\/\/sync\.example\.com\/entrar\//);
  const redeemed = await (await fetch(`${base}/v1/invite/redeem`, { method: "POST", body: JSON.stringify({ code: created.code }) })).json();
  const token = new URL(redeemed.link).searchParams.get("token");

  const ws = new WebSocket(`${base.replace("http", "ws")}/v1/ws?token=${token}`);
  await new Promise((r) => ws.once("message", r));
  const closed = new Promise((r) => ws.once("close", r));

  const text = await (await api("state")).text();
  assert.ok(!text.includes(token), "state must not contain tokens");
  const [access] = JSON.parse(text).accesses;
  assert.equal(access.name, "Ana phone");

  assert.equal((await api("revoke", { id: access.id })).status, 200);
  await closed;
  assert.equal((await fetch(`${base}/v1/whoami`, { headers: { authorization: `Bearer ${token}` } })).status, 401);
  // the used invitation must not hand the revoked connection out again
  assert.equal((await fetch(`${base}/v1/invite/redeem`, { method: "POST", body: JSON.stringify({ code: created.code }) })).status, 410);
});

test("bad input is refused", async () => {
  assert.equal((await api("invite", { vault: "../x", name: "a" })).status, 400);
  assert.equal((await api("invite", { vault: "team", name: "" })).status, 400);
  assert.equal((await api("invite", { vault: "team", name: "a", days: 500 })).status, 400);
  assert.equal((await api("constructor", {})).status, 404);
});

test("a wrong password is refused and guessing gets locked out", async () => {
  for (let i = 0; i < 10; i++) assert.equal((await api("state", null, "nope", "10.0.0.9")).status, 401);
  assert.equal((await api("state", null, PASSWORD, "10.0.0.9")).status, 429);
  // a forged earlier hop doesn't dodge the lock
  assert.equal((await api("state", null, PASSWORD, "1.2.3.4, 10.0.0.9")).status, 429);
  assert.equal((await api("state", null, PASSWORD, "10.0.0.2")).status, 200);
});
