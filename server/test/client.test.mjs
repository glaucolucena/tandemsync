// Teste de integração: o cliente do plugin (src/remote.ts, compilado na hora) contra o servidor real.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const pluginDir = path.resolve(here, "../..");
const { build } = createRequire(path.join(pluginDir, "package.json"))("esbuild");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "osync-c-"));
await build({ entryPoints: [path.join(pluginDir, "src/remote.ts")], bundle: true, format: "esm", platform: "node", outfile: path.join(dir, "remote.mjs"), logLevel: "silent" });
globalThis.window = globalThis;
const { RemoteClient } = await import(pathToFileURL(path.join(dir, "remote.mjs")));

process.env.DATA_DIR = dir;
fs.writeFileSync(path.join(dir, "tokens.json"), JSON.stringify({ A: { tenant: "t1", name: "pc" }, B: { tenant: "t1", name: "celular" }, BAD: { tenant: "t2" } }));
const { createServer } = await import("../server.mjs");
let server, url;
before(() => new Promise((r) => { server = createServer().listen(0, () => { url = `http://127.0.0.1:${server.address().port}`; r(); }); }));
after(() => { server.closeAllConnections?.(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const row = (o = {}) => ({ id: "v:n.md", vault_id: "v", path: "n.md", content: "oi", mtime: 1, ctime: 1, size: 2, ...o });
const until = async (fn, ms = 2000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 10)); } throw new Error("tempo esgotado"); };

test("whoami aceita token válido e recusa inválido", async () => {
  assert.equal((await new RemoteClient(url, "A").whoami()).tenant, "t1");
  await assert.rejects(new RemoteClient(url, "nope").whoami(), (e) => e.status === 401);
});

test("builder: upsert, update condicional, single, in, order, range, delete", async () => {
  const c = new RemoteClient(url, "A");
  const up = await c.from("vault_files").upsert(row()).select("updated_at").single();
  assert.ok(up.data.updated_at);
  const ru = up.data.updated_at;
  const win = await c.from("vault_files").update({ content: "novo" }).eq("id", "v:n.md").eq("updated_at", ru).select("updated_at");
  assert.equal(win.data.length, 1);
  const lose = await c.from("vault_files").update({ content: "velho" }).eq("id", "v:n.md").eq("updated_at", ru).select("updated_at");
  assert.equal(lose.data.length, 0);
  const one = await c.from("vault_files").select("content").eq("id", "v:n.md").single();
  assert.equal(one.data.content, "novo");
  const miss = await c.from("vault_files").select("content").eq("id", "nada").single();
  assert.equal(miss.error.code, "PGRST116");
  const dup = await c.from("vault_files").upsert(row({ content: "x" }), { onConflict: "id", ignoreDuplicates: true }).select("updated_at");
  assert.equal(dup.data.length, 0);
  const del = await c.from("vault_files").delete().eq("vault_id", "v").eq("deleted", false).select("id");
  assert.equal(del.data.length, 1);
});

test("erro de rede vira {error} com mensagem reconhecível", async () => {
  const r = await new RemoteClient("http://127.0.0.1:1", "A").from("vault_files").select("id");
  assert.match(r.error.message, /fetch failed|ECONN|failed/i);
});

test("canal: postgres_changes entre dois dispositivos, broadcast e presença", async () => {
  const a = new RemoteClient(url, "A"), b = new RemoteClient(url, "B");
  const changes = [];
  const feed = b.channel("vault-v").on("postgres_changes", { event: "*", schema: "public", table: "vault_files", filter: "vault_id=eq.v" }, (p) => changes.push(p));
  const st = []; feed.subscribe((s) => st.push(s));
  await until(() => st.includes("SUBSCRIBED"));
  await a.from("vault_files").upsert(row({ id: "v:z.md", path: "z.md" }));
  await until(() => changes.length);
  assert.equal(changes[0].new.path, "z.md");
  await a.from("vault_files").upsert(row({ id: "o:z.md", vault_id: "outro", path: "z.md" }));
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(changes.length, 1); // filtro por vault_id respeitado

  const got = [], pres = [];
  const ca = a.channel("sbj-live-x", { config: { presence: { key: "ka" } } }).on("broadcast", { event: "m" }, (m) => got.push(m.payload)).on("presence", { event: "sync" }, () => pres.push(1));
  const cb = b.channel("sbj-live-x", { config: { presence: { key: "kb" } } }).on("broadcast", { event: "m" }, (m) => got.push(m.payload));
  const sa = [], sb = [];
  ca.subscribe((s) => sa.push(s)); cb.subscribe((s) => sb.push(s));
  await until(() => sa.includes("SUBSCRIBED") && sb.includes("SUBSCRIBED"));
  await cb.track({ key: "kb", name: "celular" });
  await until(() => pres.length);
  assert.equal(ca.presenceState().kb[0].name, "celular");
  await cb.send({ type: "broadcast", event: "m", payload: { t: "tick", u: "abc" } });
  await until(() => got.length);
  assert.equal(got[0].u, "abc");
  await a.removeAllChannels(); await b.removeAllChannels();
  assert.equal(ca.state, "closed");
});

test("storage: upload, download, list, move, remove", async () => {
  const bucket = new RemoteClient(url, "A").storage.from("vault-files");
  assert.equal((await bucket.upload("u/v/img.png", new Uint8Array([9, 8, 7]).buffer, { upsert: true })).error, null);
  const dl = await bucket.download("u/v/img.png");
  assert.deepEqual([...new Uint8Array(await dl.data.arrayBuffer())], [9, 8, 7]);
  assert.deepEqual((await bucket.list("u/v")).data, [{ name: "img.png" }]);
  assert.equal((await bucket.move("u/v/img.png", "u/v/novo.png")).error, null);
  assert.equal((await bucket.download("u/v/img.png")).error.status, 404);
  assert.equal((await bucket.remove(["u/v/novo.png"])).error, null);
  assert.equal((await bucket.download("u/v/novo.png")).error.status, 404);
});
