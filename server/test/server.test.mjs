import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import WebSocket from "ws";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "osync-"));
process.env.DATA_DIR = dir;
fs.writeFileSync(path.join(dir, "tokens.json"), JSON.stringify({ A: { tenant: "t1" }, B: { tenant: "t1" }, X: { tenant: "t2" } }));
const { createServer } = await import("../server.mjs");
let server, base;
before(() => new Promise((r) => { server = createServer().listen(0, () => { base = `127.0.0.1:${server.address().port}`; r(); }); }));
after(() => { server.closeAllConnections?.(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const q = async (tok, body) => (await fetch(`http://${base}/v1/q`, { method: "POST", headers: { authorization: `Bearer ${tok}` }, body: JSON.stringify(body) })).json();
const F = (o = {}) => ({ id: "v:a.md", vault_id: "v", path: "a.md", content: "oi", mtime: 1, ctime: 1, size: 2, ...o });
const open = (tok, topic, peer) => new Promise((r) => { const w = new WebSocket(`ws://${base}/v1/ws?token=${tok}&topic=${topic}&peer=${peer}`); w.on("message", function f(d) { if (JSON.parse(d).t === "ready") { w.off("message", f); r(w); } }); });
const next = (w, t) => new Promise((r) => w.on("message", function f(d) { const m = JSON.parse(d); if (m.t === t) { w.off("message", f); r(m); } }));

test("exige token e isola tenants", async () => {
  assert.equal((await fetch(`http://${base}/v1/q`, { method: "POST" })).status, 401);
  await q("A", { table: "vault_files", op: "upsert", values: F() });
  const o = await q("X", { table: "vault_files", op: "select", filters: [{ c: "id", o: "eq", v: "v:a.md" }] });
  assert.deepEqual(o.data, []);
});

test("updated_at sai como ISO e update condicional só vence uma vez", async () => {
  const up = await q("A", { table: "vault_files", op: "upsert", values: F({ id: "v:b.md", path: "b.md" }), columns: "updated_at" });
  const ru = up.data[0].updated_at;
  assert.match(ru, /^\d{4}-\d\d-\d\dT[\d:.]+Z$/);
  const cond = (content) => q("B", { table: "vault_files", op: "update", values: { content }, columns: "updated_at",
    filters: [{ c: "id", o: "eq", v: "v:b.md" }, { c: "updated_at", o: "eq", v: ru }] });
  assert.equal((await cond("b")).data.length, 1);
  assert.equal((await cond("a")).data.length, 0); // quem chegou com updated_at velho não sobrescreve
  const now = await q("A", { table: "vault_files", op: "select", columns: "content", filters: [{ c: "id", o: "eq", v: "v:b.md" }] });
  assert.equal(now.data[0].content, "b");
});

test("ignoreDuplicates não sobrescreve e devolve vazio", async () => {
  const r = await q("A", { table: "vault_files", op: "upsert", ignoreDuplicates: true, values: F({ content: "novo" }), columns: "updated_at" });
  assert.deepEqual(r.data, []);
});

test("cursor gte, ordem, paginação por range e in", async () => {
  for (const n of ["c", "d", "e"]) await q("A", { table: "vault_files", op: "upsert", values: F({ id: `v:${n}.md`, path: `${n}.md` }) });
  const todos = await q("A", { table: "vault_files", op: "select", columns: "id,updated_at", filters: [{ c: "vault_id", o: "eq", v: "v" }], order: [{ c: "id" }], range: [0, 1] });
  assert.equal(todos.data.length, 2);
  const cursor = (await q("A", { table: "vault_files", op: "select", columns: "updated_at", order: [{ c: "updated_at", asc: false }], limit: 1 })).data[0].updated_at;
  const desde = await q("A", { table: "vault_files", op: "select", columns: "id", filters: [{ c: "updated_at", o: "gte", v: cursor }] });
  assert.equal(desde.data.length, 1);
  const ins = await q("A", { table: "vault_files", op: "select", columns: "id", filters: [{ c: "id", o: "in", v: ["v:c.md", "v:d.md", "nada"] }] });
  assert.equal(ins.data.length, 2);
});

test("feed do cofre avisa o outro dispositivo no formato postgres_changes", async () => {
  const w = await open("B", "vault", "b");
  const got = next(w, "change");
  await q("A", { table: "vault_files", op: "upsert", values: F({ id: "v:f.md", path: "f.md" }) });
  const m = await got;
  assert.equal(m.eventType, "INSERT"); assert.equal(m.new.id, "v:f.md");
  const del = next(w, "change");
  await q("A", { table: "vault_files", op: "delete", filters: [{ c: "id", o: "eq", v: "v:f.md" }] });
  assert.equal((await del).eventType, "DELETE");
  w.close();
});

test("versões: snapshot automático e insert manual", async () => {
  await q("A", { table: "vault_files", op: "upsert", values: F({ id: "v:g.md", path: "g.md", content: "1" }) });
  await q("A", { table: "vault_files", op: "upsert", values: F({ id: "v:g.md", path: "g.md", content: "2" }) });
  await q("A", { table: "vault_file_versions", op: "insert", values: { file_id: "v:g.md", vault_id: "v", path: "g.md", content: "manual", size: 6, device_name: "pc" } });
  const v = await q("A", { table: "vault_file_versions", op: "select", columns: "id,created_at,content", filters: [{ c: "file_id", o: "eq", v: "v:g.md" }], order: [{ c: "created_at", asc: false }] });
  assert.deepEqual(v.data.map((x) => x.content), ["manual", "1"]);
});

test("relé ao vivo não ecoa e presença lista os pares", async () => {
  const [a, b] = await Promise.all([open("A", "live:x", "pa"), open("B", "live:x", "pb")]);
  const pres = next(a, "presence");
  b.send(JSON.stringify({ t: "track", meta: { name: "Maria" } }));
  assert.equal((await pres).peers.pb.name, "Maria");
  const msg = next(a, "bc");
  b.send(JSON.stringify({ t: "bc", payload: { u: "abc" } }));
  assert.equal((await msg).payload.u, "abc");
  a.close(); b.close();
});

test("anexos: grava, lista, lê, move, remove e bloqueia caminho fora da pasta", async () => {
  const H = { authorization: "Bearer A" };
  await fetch(`http://${base}/v1/blobs/img/a.png`, { method: "PUT", headers: H, body: Buffer.from([1, 2, 3]) });
  await fetch(`http://${base}/v1/blobs/move`, { method: "POST", headers: H, body: JSON.stringify({ from: "img/a.png", to: "img/b.png" }) });
  const l = await (await fetch(`http://${base}/v1/blobs/img?list`, { headers: H })).json();
  assert.deepEqual(l.names, ["b.png"]);
  const g = await fetch(`http://${base}/v1/blobs/img/b.png`, { headers: H });
  assert.deepEqual([...new Uint8Array(await g.arrayBuffer())], [1, 2, 3]);
  const bad = await fetch(`http://${base}/v1/blobs/move`, { method: "POST", headers: H, body: JSON.stringify({ from: "img/b.png", to: "../../escapou.png" }) });
  assert.equal(bad.status, 400);
  await fetch(`http://${base}/v1/blobs/remove`, { method: "POST", headers: H, body: JSON.stringify({ keys: ["img/b.png"] }) });
  assert.equal((await fetch(`http://${base}/v1/blobs/img/b.png`, { headers: H })).status, 404);
});

test("responde ao preflight CORS do Obsidian", async () => {
  const r = await fetch(`http://${base}/v1/q`, { method: "OPTIONS", headers: { origin: "app://obsidian.md", "access-control-request-method": "POST", "access-control-request-headers": "authorization" } });
  assert.equal(r.status, 204);
  assert.equal(r.headers.get("access-control-allow-origin"), "*");
  assert.match(r.headers.get("access-control-allow-headers"), /authorization/);
});
