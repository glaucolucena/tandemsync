import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const admin = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../admin.mjs");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "osync-adm-"));
const run = (...args) => spawnSync(process.execPath, [admin, ...args], { env: { ...process.env, DATA_DIR: dir, PUBLIC_URL: "https://sync.exemplo.com/" }, encoding: "utf8" });

test("add cria acesso, link traz servidor e token, list mascara, revoke apaga", () => {
  const add = run("add", "team", "Maria celular");
  assert.equal(add.status, 0);
  const url = new URL(add.stdout.trim());
  assert.equal(url.protocol, "obsidian:");
  assert.equal(url.searchParams.get("server"), "https://sync.exemplo.com");
  const token = url.searchParams.get("token");
  assert.match(token, /^[0-9a-f]{48}$/);

  const tokens = JSON.parse(fs.readFileSync(path.join(dir, "tokens.json"), "utf8"));
  assert.deepEqual(tokens[token], { tenant: "team", name: "Maria celular" });
  assert.equal(fs.statSync(path.join(dir, "tokens.json")).mode & 0o777, 0o600);

  assert.equal(run("link", "maria CELULAR").stdout.trim(), add.stdout.trim());
  const list = run("list").stdout;
  assert.match(list, /Maria celular/);
  assert.ok(!list.includes(token), "o token inteiro não pode aparecer na listagem");

  assert.equal(run("add", "team", "Maria celular").status, 1);
  assert.equal(run("revoke", "Maria celular").status, 0);
  assert.equal(run("link", "Maria celular").status, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("recusa nome de cofre com caracteres perigosos", () => {
  assert.equal(run("add", "../x", "p").status, 1);
});
