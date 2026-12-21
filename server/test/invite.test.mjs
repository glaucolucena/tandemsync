import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "osync-inv-"));
const plug = path.join(dir, "plugin"); fs.mkdirSync(plug);
for (const f of ["main.js", "manifest.json", "styles.css"]) fs.writeFileSync(path.join(plug, f), `conteudo ${f}`);
process.env.DATA_DIR = dir; process.env.PUBLIC_URL = "https://sync.exemplo.com"; process.env.PLUGIN_DIR = plug;
const { createServer } = await import("../server.mjs");
let server, base;
before(() => new Promise((r) => { server = createServer().listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); }));
after(() => { server.closeAllConnections?.(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const admin = (...a) => spawnSync(process.execPath, [path.join(here, "../admin.mjs"), ...a], { env: { ...process.env }, encoding: "utf8" });
const newInvite = (name = "Maria celular", days) => { const r = admin("invite", "team", name, ...(days ? [String(days)] : [])); assert.equal(r.status, 0, r.stderr); return r.stdout.trim().split("/entrar/")[1]; };
const redeem = (code) => fetch(`${base}/v1/invite/redeem`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });

test("admin cria convite e a página abre sem revelar token", async () => {
  const code = newInvite();
  assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const res = await fetch(`${base}/entrar/${code}`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /Maria celular/); assert.match(html, /team/);
  assert.ok(!/token=/.test(html), "a página não pode conter token");
  assert.match(res.headers.get("content-security-policy"), /script-src 'nonce-/);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.match(res.headers.get("x-robots-tag"), /noindex/);
  // aceita o código em minúsculas e sem hífens
  assert.equal((await fetch(`${base}/entrar/${code.toLowerCase().replaceAll("-", "")}`)).status, 200);
});

test("o conteúdo de cada idioma fica dentro do seu <span data-l>, sem vazar", async () => {
  const html = await (await fetch(`${base}/entrar/${newInvite("Gui notebook")}`)).text();
  // blocos de lista nunca podem estar dentro de <p> (o navegador fecharia o <p> e o texto fugiria do controle de idioma)
  assert.ok(!/<p[^>]*>(?:(?!<\/p>).)*<ol/s.test(html), "ol dentro de p");
  // cada texto em PT tem o par em EN: mesma quantidade de spans
  assert.equal((html.match(/data-l="pt"/g) ?? []).length, (html.match(/data-l="en"/g) ?? []).length);
});

test("resgatar entrega um link que funciona no servidor, uma vez só", async () => {
  const code = newInvite("Ana notebook");
  const r = await redeem(code);
  assert.equal(r.status, 200);
  const j = await r.json();
  const u = new URL(j.link);
  assert.equal(u.protocol, "obsidian:"); assert.equal(u.hostname, "tandemsync");
  assert.equal(u.searchParams.get("server"), "https://sync.exemplo.com");
  const token = u.searchParams.get("token");
  const who = await (await fetch(`${base}/v1/whoami`, { headers: { authorization: `Bearer ${token}` } })).json();
  assert.deepEqual(who, { tenant: "team", name: "Ana notebook" });
  // repetir dentro da janela de reenvio devolve o mesmo link, sem criar outro acesso
  const again = await (await redeem(code)).json();
  assert.equal(again.link, j.link);
  assert.equal(Object.keys(JSON.parse(fs.readFileSync(path.join(dir, "tokens.json"), "utf8"))).filter((t) => t === token).length, 1);
});

test("depois da janela de reenvio o convite está usado", async () => {
  const code = newInvite("Bia celular");
  await redeem(code);
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(path.join(dir, "sync.db"));
  db.prepare("UPDATE invites SET redeemed_at = redeemed_at - 20*60*1000 WHERE name='Bia celular'").run();
  db.close();
  const r = await redeem(code);
  assert.equal(r.status, 410); assert.match((await r.json()).error, /já usado/);
  const page = await fetch(`${base}/entrar/${code}`);
  assert.equal(page.status, 410); assert.match(await page.text(), /já foi usado/);
});

test("convite expirado, inexistente e nome repetido", async () => {
  const code = newInvite("Caio notebook");
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(path.join(dir, "sync.db"));
  db.prepare("UPDATE invites SET expires_at = ? WHERE name='Caio notebook'").run(Date.now() - 1000); db.close();
  assert.equal((await redeem(code)).status, 410);
  assert.equal((await redeem("AAAA-BBBB-CCCC")).status, 410);
  assert.equal((await fetch(`${base}/entrar/AAAA-BBBB-CCCC`)).status, 410);
  // mesmo nome de convite duas vezes: o segundo acesso ganha sufixo e não sobrescreve
  const c1 = newInvite("Duda celular"), c2 = newInvite("Duda celular");
  const t = async (c) => new URL((await (await redeem(c)).json()).link).searchParams.get("token");
  const [t1, t2] = [await t(c1), await t(c2)];
  const names = [t1, t2].map((tk) => JSON.parse(fs.readFileSync(path.join(dir, "tokens.json"), "utf8"))[tk].name);
  assert.deepEqual(names, ["Duda celular", "Duda celular (2)"]);
});

test("QR só existe para convite válido e não contém token", async () => {
  const code = newInvite("Edu tablet");
  const r = await fetch(`${base}/entrar/${code}/qr.svg`);
  assert.equal(r.status, 200); assert.match(r.headers.get("content-type"), /svg/);
  assert.ok(!(await r.text()).includes("token"));
  assert.equal((await fetch(`${base}/entrar/AAAA-BBBB-CCCC/qr.svg`)).status, 404);
});

test("download do plugin: só os três arquivos, sem escapar da pasta", async () => {
  assert.equal(await (await fetch(`${base}/baixar/main.js`)).text(), "conteudo main.js");
  assert.equal((await fetch(`${base}/baixar/server.mjs`)).status, 404);
  assert.equal((await fetch(`${base}/baixar/..%2Fsync.db`)).status, 404);
});

test("zip do plugin: um arquivo só, com a pasta tandemsync/ e download forçado", async () => {
  const r = await fetch(`${base}/baixar/tandemsync.zip`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "application/zip");
  assert.match(r.headers.get("content-disposition"), /attachment; filename="tandemsync.zip"/);
  const buf = Buffer.from(await r.arrayBuffer());
  assert.equal(buf.readUInt32LE(0), 0x04034b50);           // começa como zip
  assert.equal(buf.readUInt32LE(buf.length - 22), 0x06054b50); // termina com o registro final
  const names = [];
  let o = buf.readUInt32LE(buf.length - 6);                // início do diretório central
  while (buf.readUInt32LE(o) === 0x02014b50) { const n = buf.readUInt16LE(o + 28); names.push(buf.toString("utf8", o + 46, o + 46 + n)); o += 46 + n; }
  assert.deepEqual(names.sort(), ["tandemsync/main.js", "tandemsync/manifest.json", "tandemsync/styles.css"]);
  const one = await fetch(`${base}/baixar/main.js`);
  assert.match(one.headers.get("content-disposition"), /attachment/);
});

test("convites: listar e apagar; dias inválidos recusados", () => {
  const c = newInvite("Fabi celular", 3);
  assert.match(admin("invites").stdout, new RegExp(c));
  assert.equal(admin("invite", "team", "X", "0").status, 1);
  assert.equal(admin("invite", "team", "X", "999").status, 1);
  assert.match(admin("uninvite", c).stdout, /apagado/);
  assert.ok(!admin("invites").stdout.includes(c));
});

test("limita tentativas seguidas de um mesmo endereço", async () => {
  let last = 0;
  for (let i = 0; i < 40; i++) last = (await fetch(`${base}/entrar/AAAA-BBBB-C${String(i).padStart(3, "D")}`)).status;
  assert.equal(last, 429);
});
