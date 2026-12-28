import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-"));
fs.writeFileSync(path.join(dir, "tokens.json"), JSON.stringify({ SYNC: { tenant: "t1", name: "pc" }, OTHER: { tenant: "t2", name: "pc2" } }));
Object.assign(process.env, { DATA_DIR: dir, MCP_ENABLED: "1", ADMIN_PASSWORD: "setup-key-123456", PUBLIC_URL: "https://sync.example.com" });
const { createServer } = await import("../server.mjs");
const server = createServer();
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const cli = (...args) => execFileSync("node", [fileURLToPath(new URL("../mcp-token.mjs", import.meta.url)), ...args], { env: process.env }).toString();
const token = cli("create", "t1", "claude", "--folders", "cerebro", "--exclude", "cerebro/memoria").match(/Bearer (\S+)/)[1];

async function seed(sync, p, content, extra = {}) {
  const res = await fetch(`${base}/v1/q`, { method: "POST", headers: { authorization: `Bearer ${sync}` },
    body: JSON.stringify({ op: "insert", table: "vault_files", values: { id: `${sync}:${p}`, vault_id: "v", path: p, content, is_binary: false, deleted: false, size: content.length, ...extra } }) });
  assert.equal((await res.json()).error, null);
}
await seed("SYNC", "cerebro/índice.md", "# Índice\nPendências do projeto");
await seed("SYNC", "cerebro/memoria/x.md", "SEGREDO-memoria");
await seed("SYNC", "pessoal/financas.md", "SEGREDO-financas");
await seed("SYNC", "cerebro/.obsidian/a.md", "SEGREDO-oculto");
await seed("SYNC", "cerebro/apagada.md", "SEGREDO-apagada", { deleted: true });
await seed("SYNC", "cerebro/longa.md", "a".repeat(70_000));
await seed("OTHER", "cerebro/alheia.md", "SEGREDO-outro-cofre");

const post = (body, tok = token) => fetch(`${base}/mcp`, { method: "POST", headers: tok ? { authorization: `Bearer ${tok}` } : {}, body: typeof body === "string" ? body : JSON.stringify(body) });
const rpc = async (method, params) => (await post({ jsonrpc: "2.0", id: 1, method, params })).json();
const call = async (name, args) => (await rpc("tools/call", { name, arguments: args })).result;
const text = async (name, args) => (await call(name, args)).content[0].text;

test("only an MCP token in the header gets in, and it cannot use the sync API", async () => {
  for (const bad of ["", "SYNC", "nope"]) assert.equal((await post({}, bad)).status, 401);
  assert.equal((await fetch(`${base}/mcp?token=${token}`, { method: "POST" })).status, 401);
  assert.equal((await fetch(`${base}/v1/whoami`, { headers: { authorization: `Bearer ${token}` } })).status, 401);
  assert.equal((await fetch(`${base}/mcp`, { headers: { authorization: `Bearer ${token}` } })).status, 405);
});

test("handshake, tool list and bad requests", async () => {
  assert.equal((await rpc("initialize", { protocolVersion: "2025-06-18" })).result.protocolVersion, "2025-06-18");
  assert.equal((await post({ jsonrpc: "2.0", method: "notifications/initialized" })).status, 202);
  assert.deepEqual((await rpc("tools/list")).result.tools.map((t) => t.name), ["listar_notas", "buscar", "ler_nota"]);
  assert.equal((await rpc("tools/call", { name: "constructor" })).error.code, -32602);
  assert.equal((await post("{")).status, 400);
  assert.equal((await post("null")).status, 400);
  assert.equal((await post("x".repeat(70_000))).status, 413);
});

test("only the allowed folders of this vault are visible", async () => {
  assert.equal(await text("listar_notas", {}), "cerebro/longa.md\ncerebro/índice.md");
  assert.equal(await text("listar_notas", { pasta: "pessoal" }), "Nenhuma nota liberada.");
  assert.equal(await text("buscar", { texto: "segredo" }), "Nada encontrado.");
  assert.match(await text("buscar", { texto: "pendencias" }), /índice\.md: Pendências/);
  for (const p of ["pessoal/financas.md", "cerebro/memoria/x.md", "cerebro/.obsidian/a.md", "cerebro/apagada.md", "cerebro/alheia.md", "cerebro/../pessoal/financas.md"])
    assert.equal((await call("ler_nota", { caminho: p })).isError, true, p);
});

test("long notes come in parts", async () => {
  assert.match(await text("ler_nota", { caminho: "cerebro/longa.md" }), /inicio=60000\]$/);
  assert.equal((await text("ler_nota", { caminho: "cerebro/longa.md", inicio: 60000 })).length, 10_000);
});

test("a note can only be created, new, in the write folder", async () => {
  assert.equal((await rpc("tools/call", { name: "criar_nota", arguments: { nome: "a", conteudo: "b" } })).error.code, -32602);
  assert.throws(() => cli("set-write", "claude", "pessoal"));
  assert.throws(() => cli("set-write", "claude", "cerebro/memoria"));
  cli("set-write", "claude", "cerebro/entrada");
  assert.equal((await rpc("tools/list")).result.tools.at(-1).name, "criar_nota");
  assert.equal(await text("criar_nota", { nome: "Ideia nova", conteudo: "texto" }), "Nota criada: cerebro/entrada/Ideia nova.md");
  assert.match(await text("ler_nota", { caminho: "cerebro/entrada/Ideia nova.md" }), /^---\norigem: "claude"\n.*\ntexto$/s);
  const rows = (await (await fetch(`${base}/v1/q`, { method: "POST", headers: { authorization: "Bearer SYNC" },
    body: JSON.stringify({ op: "select", table: "vault_files", filters: [] }) })).json()).data;
  const row = rows.find((r) => r.path === "cerebro/entrada/Ideia nova.md");
  assert.deepEqual([row.id, row.vault_id], ["v::cerebro__SLASH__entrada__SLASH__Ideia nova.md", "v"]);
  for (const nome of ["ideia NOVA", "../fora", "a/b", ".oculta", "", "x".repeat(101)])
    assert.equal((await call("criar_nota", { nome, conteudo: "c" })).isError, true, nome);
  assert.equal((await call("criar_nota", { nome: "vazia", conteudo: " " })).isError, true);
});

test("the management screen creates and removes connections, only for who runs the vault", async () => {
  let session = "";
  const admin = async (action, body) => {
    const res = await fetch(`${base}/admin/api/${action}`, { method: body ? "POST" : "GET", headers: session ? { authorization: "Session " + session } : {}, body: body && JSON.stringify(body) });
    return { status: res.status, ...(await res.json()) };
  };
  assert.equal((await admin("ai-create", { vault: "t1" })).status, 401);
  session = (await admin("login", { login: "dono@example.com", password: "setup-key-123456" })).session;
  session = (await admin("password", { password: "uma-senha-boa-1" })).session;
  assert.equal((await admin("ai-create", { vault: "nao-existe", name: "x", folders: "a" })).status, 403);
  for (const bad of [{ folders: "" }, { folders: "../a" }, { folders: "cerebro", write: ".obsidian" }, { folders: "cerebro", exclude: "cerebro/memoria", write: "cerebro/memoria" }])
    assert.equal((await admin("ai-create", { vault: "t1", name: "x", ...bad })).status, 400, JSON.stringify(bad));
  const made = await admin("ai-create", { vault: "t1", name: "Hermes", folders: "cerebro", exclude: "cerebro/memoria", write: "entrada/hermes" });
  assert.equal(made.url, "https://sync.example.com/mcp");
  assert.equal((await admin("ai-create", { vault: "t1", name: "Hermes", folders: "cerebro" })).status, 409);
  assert.equal((await post({ jsonrpc: "2.0", id: 1, method: "ping" }, made.token)).status, 200);
  let vault = (await admin("state")).vaults.find((v) => v.name === "t1");
  assert.deepEqual(vault.ai.map((c) => [c.name, c.folders.join(), c.write, c.seen > 0, c.active]).at(-1), ["Hermes", "cerebro,entrada/hermes", "entrada/hermes", true, true]);
  assert.ok(!JSON.stringify(vault).includes(made.token));
  const { id } = vault.ai.find((c) => c.name === "Hermes");
  await admin("ai-revoke", { vault: "t2", id }); // another vault's id does nothing
  assert.equal((await post({ jsonrpc: "2.0", id: 1, method: "ping" }, made.token)).status, 200);
  await admin("ai-revoke", { vault: "t1", id });
  assert.equal((await post({}, made.token)).status, 401);
  assert.equal((await admin("state")).vaults.find((v) => v.name === "t1").ai.length, 1); // the one from the command line
});

test("revoking cuts access at once", async () => {
  cli("revoke", "claude");
  assert.equal((await post({})).status, 401);
});
