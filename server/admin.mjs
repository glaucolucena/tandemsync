#!/usr/bin/env node
// Administração dos acessos do servidor TandemSync.
//   node admin.mjs add <cofre> "<nome da pessoa/dispositivo>"   cria um acesso e mostra o link de conexão
//   node admin.mjs link "<nome>"                                  mostra de novo o link de um acesso existente
//   node admin.mjs invite <cofre> "<nome>" [dias]                cria um convite de uso único e mostra o endereço da página
//   node admin.mjs invites                                        lista os convites
//   node admin.mjs uninvite <código>                              apaga um convite
//   node admin.mjs list                                           lista os acessos (token mascarado)
//   node admin.mjs revoke "<nome>"                                apaga o acesso; o dispositivo perde a conexão
// Variáveis: DATA_DIR (padrão ./data), TOKENS_FILE, PUBLIC_URL (endereço que o plugin usa, ex.: https://sync.exemplo.com).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { loadTokens, saveTokens } from "./tokens.mjs";
import { initInvites, createInvite, listInvites, deleteInvite, DEFAULT_DAYS } from "./invites.mjs";

const DATA = process.env.DATA_DIR ?? "./data";
const FILE = process.env.TOKENS_FILE ?? path.join(DATA, "tokens.json");
const PUBLIC_URL = (process.env.PUBLIC_URL ?? "").replace(/\/+$/, "");

const load = () => loadTokens(FILE);
const save = (d) => saveTokens(FILE, d);
const openDb = () => { fs.mkdirSync(DATA, { recursive: true }); const db = new DatabaseSync(path.join(DATA, "sync.db")); db.exec("PRAGMA busy_timeout=5000"); initInvites(db); return db; };
const mask = (t) => `${t.slice(0, 4)}…${t.slice(-2)}`;
const fail = (m) => { console.error(m); process.exit(1); };
const findByName = (d, name) => Object.entries(d).filter(([, v]) => (v.name ?? "").toLowerCase() === name.toLowerCase());
const link = (token) => {
  if (!PUBLIC_URL) fail("Defina PUBLIC_URL (o endereço do servidor) para gerar o link.");
  return `obsidian://tandemsync?${new URLSearchParams({ server: PUBLIC_URL, token })}`;
};

const [cmd, a, b] = process.argv.slice(2);
const d = load();

if (cmd === "add") {
  if (!a || !b) fail('uso: add <cofre> "<nome>"');
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(a)) fail("o nome do cofre só pode ter letras, números, - e _");
  if (findByName(d, b).length) fail(`já existe um acesso chamado "${b}"`);
  const token = crypto.randomBytes(24).toString("hex");
  d[token] = { tenant: a, name: b };
  save(d);
  console.log(link(token));
} else if (cmd === "link") {
  if (!a) fail('uso: link "<nome>"');
  const hit = findByName(d, a);
  if (hit.length !== 1) fail(hit.length ? "mais de um acesso com esse nome" : "acesso não encontrado");
  console.log(link(hit[0][0]));
} else if (cmd === "invite") {
  if (!a || !b) fail('uso: invite <cofre> "<nome>" [dias]');
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(a)) fail("o nome do cofre só pode ter letras, números, - e _");
  if (!PUBLIC_URL) fail("Defina PUBLIC_URL (o endereço do servidor) para gerar o endereço do convite.");
  const days = Number(process.argv[5] ?? DEFAULT_DAYS);
  if (!Number.isFinite(days) || days <= 0 || days > 90) fail("os dias do convite devem estar entre 1 e 90");
  console.log(`${PUBLIC_URL}/entrar/${createInvite(openDb(), { tenant: a, name: b, days })}`);
} else if (cmd === "invites") {
  const rows = listInvites(openDb());
  console.log(rows.length ? rows.map((r) => `${r.code}  ${r.tenant.padEnd(12)} ${r.name.padEnd(28)} ${r.status.padEnd(9)} até ${r.expires}`).join("\n") : "(nenhum convite)");
} else if (cmd === "uninvite") {
  if (!a) fail("uso: uninvite <código>");
  console.log(deleteInvite(openDb(), a) ? "convite apagado" : "convite não encontrado");
} else if (cmd === "list") {
  const rows = Object.entries(d).map(([t, v]) => `${(v.tenant ?? v.vault ?? "?").padEnd(14)} ${(v.name ?? "").padEnd(32)} ${mask(t)}`);
  console.log(rows.length ? rows.join("\n") : "(nenhum acesso)");
} else if (cmd === "revoke") {
  if (!a) fail('uso: revoke "<nome>"');
  const hit = findByName(d, a);
  if (hit.length !== 1) fail(hit.length ? "mais de um acesso com esse nome" : "acesso não encontrado");
  delete d[hit[0][0]];
  save(d);
  console.log(`acesso "${a}" revogado`);
} else {
  fail('comandos: add <cofre> "<nome>" | link "<nome>" | list | revoke "<nome>" | invite <cofre> "<nome>" [dias] | invites | uninvite <código>');
}
