// The management screen. Data from the server is only ever written with textContent.
export function renderAdminPage({ nonce }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>TandemSync</title>
<style nonce="${nonce}">
:root { --bg:#f6f5fb; --card:#fff; --text:#1d1b26; --soft:#6b6779; --line:#e4e1ee; --accent:#6d4aff; --tint:#efebff; --on:#fff; --bad:#c0362c; --good:#1f8a5b; --warn:#a86a00; }
@media (prefers-color-scheme: dark) { :root { --bg:#141319; --card:#1d1c25; --text:#eceaf4; --soft:#a19db3; --line:#302e3d; --accent:#9b85ff; --tint:#2a2542; --on:#14121f; --bad:#ff8579; --good:#5fd3a0; --warn:#f0b958; } }
* { box-sizing:border-box; }
[hidden] { display:none !important; }
body { margin:0; background:var(--bg); color:var(--text); font:15px/1.55 system-ui, sans-serif; }
h1 { font-size:20px; margin:0; } h2 { font-size:18px; margin:0; } h3 { font-size:15px; margin:0 0 4px; }
p { margin:6px 0; }
.soft { color:var(--soft); } .small { font-size:13px; } .err { color:var(--bad); min-height:1.4em; }
button, .btn { font:inherit; border:1px solid var(--accent); background:var(--accent); color:var(--on); border-radius:9px; padding:9px 15px; cursor:pointer; text-decoration:none; display:inline-block; }
.ghost { background:transparent; color:var(--accent); }
.plain { background:transparent; color:var(--text); border-color:var(--line); }
.danger { background:transparent; color:var(--bad); border-color:var(--line); }
.mini { padding:4px 11px; font-size:13px; }
.link { background:none; border:0; color:var(--accent); padding:0; text-decoration:underline; }
button:focus-visible, input:focus-visible, .btn:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
input { font:inherit; width:100%; color:var(--text); background:var(--bg); border:1px solid var(--line); border-radius:9px; padding:10px 12px; }
label { display:block; margin:10px 0 0; font-size:13px; color:var(--soft); }
label input { margin-top:4px; }
.card { background:var(--card); border:1px solid var(--line); border-radius:14px; padding:20px; }
#gate { max-width:400px; margin:8vh auto; padding:0 16px; }
#gate button[type=submit] { width:100%; margin-top:16px; }
header { display:flex; justify-content:space-between; align-items:center; gap:12px; padding:14px 20px; border-bottom:1px solid var(--line); background:var(--card); }
header .right { display:flex; gap:8px; align-items:center; }
.layout { display:grid; grid-template-columns:230px minmax(0,1fr); gap:20px; max-width:1100px; margin:0 auto; padding:20px; }
@media (max-width:760px) { .layout { grid-template-columns:1fr; padding:12px; } }
nav { display:flex; flex-direction:column; gap:8px; }
nav .vault { text-align:left; background:var(--card); color:var(--text); border-color:var(--line); }
nav .vault span { display:block; font-size:12px; color:var(--soft); }
nav .vault[aria-current=true] { border-color:var(--accent); background:var(--tint); }
.stack { display:flex; flex-direction:column; gap:16px; min-width:0; }
.head { display:flex; flex-wrap:wrap; gap:12px; justify-content:space-between; align-items:center; }
.steps { display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:12px; margin-top:14px; }
.step { border:1px solid var(--line); border-radius:11px; padding:12px; }
.step b.n { display:inline-grid; place-items:center; width:24px; height:24px; border-radius:50%; background:var(--line); margin-bottom:6px; font-size:13px; }
.step.done b.n { background:var(--good); color:var(--on); }
.step.now { border-color:var(--accent); background:var(--tint); }
.step.now b.n { background:var(--accent); color:var(--on); }
.tabs { display:flex; gap:6px; margin-bottom:6px; border-bottom:1px solid var(--line); }
.tabs button { background:none; border:0; border-bottom:2px solid transparent; border-radius:0; color:var(--soft); }
.tabs button[aria-selected=true] { color:var(--text); border-color:var(--accent); }
.item { display:flex; flex-wrap:wrap; gap:10px; justify-content:space-between; align-items:center; padding:13px 2px; border-bottom:1px solid var(--line); }
.item:last-child { border-bottom:0; }
.item .actions { display:flex; gap:6px; flex-wrap:wrap; }
.dot { display:inline-block; width:9px; height:9px; border-radius:50%; background:var(--line); margin-right:8px; }
.dot.on { background:var(--good); }
.tag { font-size:12px; border-radius:99px; border:1px solid var(--line); padding:1px 9px; margin-left:8px; color:var(--soft); }
.tag.open { color:var(--good); border-color:var(--good); } .tag.expired { color:var(--warn); border-color:var(--warn); }
.empty { text-align:center; padding:28px 12px; color:var(--soft); }
dialog { border:1px solid var(--line); border-radius:14px; background:var(--card); color:var(--text); width:min(460px, calc(100vw - 24px)); padding:22px; }
dialog::backdrop { background:rgba(0,0,0,.55); }
dialog .foot { display:flex; justify-content:flex-end; gap:8px; margin-top:18px; flex-wrap:wrap; }
.qr { display:block; width:170px; height:170px; background:#fff; padding:10px; border-radius:10px; margin:12px auto; }
.share { display:flex; gap:8px; flex-wrap:wrap; margin-top:10px; }
ol { padding-left:20px; margin:8px 0; }
</style>
</head>
<body>

<main id="gate" hidden>
  <div class="card">
    <h1>TandemSync</h1>
    <h3 id="gateTitle"></h3>
    <p class="soft small" id="gateHelp"></p>
    <form id="gateForm">
      <label id="keyRow"><span data-t="key"></span><input id="key" type="password" autocomplete="off"></label>
      <label id="userRow"><span data-t="user"></span><input id="login" type="email" autocomplete="username" autocapitalize="none" required></label>
      <label><span id="passLabel"></span><input id="password" type="password" autocomplete="current-password" required></label>
      <label id="repeatRow"><span data-t="repeat"></span><input id="repeat" type="password" autocomplete="new-password"></label>
      <p class="err" id="gateErr" role="alert"></p>
      <button type="submit" id="gateBtn"></button>
    </form>
    <p class="small"><button type="button" class="link" id="forgot"></button></p>
  </div>
</main>

<div id="app" hidden>
  <header>
    <h1>TandemSync</h1>
    <div class="right"><span class="soft small" id="who"></span><button class="plain mini" id="account" data-t="account"></button><button class="plain mini" id="out" data-t="signOut"></button></div>
  </header>
  <div class="layout">
    <nav id="vaults"></nav>
    <div class="stack" id="content"></div>
  </div>
</div>

<dialog id="dlg"></dialog>

<script nonce="${nonce}">
const T = {
  en: { key:"Setup key", user:"E-mail", repeat:"Repeat the new password", temp:"Temporary password", reset:"New temporary password", resetAsk:"Create a new temporary password for this person?", tempTitle:"Temporary password", tempHelp:"Send it to the person. It is shown only now, and has to be changed at the first access.", panel:"Screen", changeTitle:"Choose your password", changeHelp:"You signed in with a temporary password. Choose yours to continue.", pass:"Password", newPass:"New password (10 characters or more)", current:"Current password",
    firstHelp:"First access: use your e-mail and the temporary password (ADMIN_PASSWORD in the server .env file).",
    signInTitle:"Sign in", signInHelp:"Manage your vaults and devices.", signIn:"Sign in", forgot:"I forgot my password", back:"Back to sign in",
    recoverTitle:"Recover access", recoverHelp:"Use the setup key from your server to choose a new password.", recover:"Save new password",
    signOut:"Sign out", account:"Account", vaults:"Vaults", newVault:"+ New vault", files:"files", devices:"devices", device1:"device", file1:"file",
    vaultName:"Vault name", vaultHint:"Letters, numbers, - and _. One vault per set of notes, for example: work, personal.", createVault:"Create vault",
    noVault:"Start by creating a vault", noVaultHelp:"A vault is one set of notes, kept apart from the others.",
    add:"Connect a device", deleteVault:"Delete vault", deleteVaultAsk:"Delete the empty vault",
    how:"How to connect", s1:"Create the vault", s1t:"Done. It keeps one set of notes.", s2:"Invite a device", s2t:"One invitation for each computer or phone.", s3:"Open it on the device", s3t:"Install TandemSync in Obsidian, use an empty vault and open the invitation.",
    tabDevices:"Devices", tabInvites:"Invitations", noDevices:"No device yet. Use “Connect a device”.", noInvites:"No invitations.",
    never:"not seen yet", seen:"seen", now:"online now", version:"plugin", rename:"Rename", revoke:"Remove", revokeAsk:"Remove this device? It stops syncing right away. Its local notes stay.",
    open:"waiting", used:"used", expired:"expired", until:"valid until", edit:"Edit", send:"Send", del:"Delete", clean:"Clear used and expired",
    person:"Person and device", personHint:"For example: Ana phone", days:"Valid for (days)", newDays:"New validity in days (empty keeps it)", invite:"Create invitation",
    ready:"Invitation ready", readyHelp:"Send this address. It works once, for one device. Or point the phone camera at the code.", copy:"Copy", copied:"Copied", email:"E-mail", message:"Your TandemSync invitation: ",
    cancel:"Cancel", save:"Save", close:"Close", confirm:"Confirm",
    people:"People who manage this server", addPerson:"Add person", remove:"Remove", removeAsk:"Remove this person’s access to the screen?", changePass:"Change my password", changed:"Password changed.",
    e_credentials:"Wrong user or password.", e_key:"Wrong setup key.", e_current:"The current password is wrong.", e_login:"Type a valid e-mail.", e_same:"Choose a password different from the temporary one.", e_self:"Not on your own account.", e_short:"The password needs 10 characters or more.", e_no_user:"There is no such e-mail.", e_mismatch:"The two passwords are different.", e_exists:"That name already exists.", e_vault:"The vault name takes letters, numbers, - and _ only.", e_name:"Fill in a name (up to 60 characters).", e_days:"Days must be between 1 and 90.", e_not_empty:"This vault still has notes or devices.", e_public_url:"Set PUBLIC_URL on the server first.", e_too_many:"Too many attempts. Wait 10 minutes.", e_other:"Could not reach the server." },
  pt: { key:"Chave de instalação", user:"E-mail", repeat:"Repita a nova senha", temp:"Senha temporária", reset:"Nova senha temporária", resetAsk:"Gerar uma nova senha temporária para esta pessoa?", tempTitle:"Senha temporária", tempHelp:"Envie para a pessoa. Ela só aparece agora e precisa ser trocada no primeiro acesso.", panel:"Tela", changeTitle:"Escolha sua senha", changeHelp:"Você entrou com uma senha temporária. Escolha a sua para continuar.", pass:"Senha", newPass:"Nova senha (10 caracteres ou mais)", current:"Senha atual",
    firstHelp:"Primeiro acesso: use seu e-mail e a senha temporária (ADMIN_PASSWORD no arquivo .env do servidor).",
    signInTitle:"Entrar", signInHelp:"Gerencie seus cofres e aparelhos.", signIn:"Entrar", forgot:"Esqueci minha senha", back:"Voltar para o login",
    recoverTitle:"Recuperar acesso", recoverHelp:"Use a chave de instalação do seu servidor para escolher uma nova senha.", recover:"Salvar nova senha",
    signOut:"Sair", account:"Conta", vaults:"Cofres", newVault:"+ Novo cofre", files:"arquivos", devices:"aparelhos", device1:"aparelho", file1:"arquivo",
    vaultName:"Nome do cofre", vaultHint:"Letras, números, - e _. Um cofre para cada conjunto de notas, por exemplo: trabalho, pessoal.", createVault:"Criar cofre",
    noVault:"Comece criando um cofre", noVaultHelp:"Um cofre é um conjunto de notas, separado dos outros.",
    add:"Conectar aparelho", deleteVault:"Apagar cofre", deleteVaultAsk:"Apagar o cofre vazio",
    how:"Como conectar", s1:"Criar o cofre", s1t:"Feito. Ele guarda um conjunto de notas.", s2:"Convidar um aparelho", s2t:"Um convite para cada computador ou celular.", s3:"Abrir no aparelho", s3t:"Instale o TandemSync no Obsidian, use um cofre vazio e abra o convite.",
    tabDevices:"Aparelhos", tabInvites:"Convites", noDevices:"Nenhum aparelho ainda. Use “Conectar aparelho”.", noInvites:"Nenhum convite.",
    never:"ainda não visto", seen:"visto", now:"conectado agora", version:"plugin", rename:"Renomear", revoke:"Remover", revokeAsk:"Remover este aparelho? Ele para de sincronizar na hora. As notas dele continuam nele.",
    open:"aguardando", used:"usado", expired:"expirado", until:"vale até", edit:"Editar", send:"Enviar", del:"Apagar", clean:"Limpar usados e expirados",
    person:"Pessoa e aparelho", personHint:"Por exemplo: Ana celular", days:"Validade (dias)", newDays:"Nova validade em dias (vazio mantém)", invite:"Criar convite",
    ready:"Convite pronto", readyHelp:"Envie este endereço. Vale uma vez, para um aparelho. Ou aponte a câmera do celular para o código.", copy:"Copiar", copied:"Copiado", email:"E-mail", message:"Seu convite do TandemSync: ",
    cancel:"Cancelar", save:"Salvar", close:"Fechar", confirm:"Confirmar",
    people:"Quem administra este servidor", addPerson:"Adicionar pessoa", remove:"Remover", removeAsk:"Tirar o acesso desta pessoa à tela?", changePass:"Trocar minha senha", changed:"Senha trocada.",
    e_credentials:"Usuário ou senha incorretos.", e_key:"Chave de instalação incorreta.", e_current:"A senha atual está errada.", e_login:"Digite um e-mail válido.", e_same:"Escolha uma senha diferente da temporária.", e_self:"Não na sua própria conta.", e_short:"A senha precisa de 10 caracteres ou mais.", e_no_user:"Esse e-mail não existe.", e_mismatch:"As duas senhas estão diferentes.", e_exists:"Esse nome já existe.", e_vault:"O nome do cofre só aceita letras, números, - e _.", e_name:"Preencha um nome (até 60 caracteres).", e_days:"Os dias devem estar entre 1 e 90.", e_not_empty:"Este cofre ainda tem notas ou aparelhos.", e_public_url:"Defina PUBLIC_URL no servidor primeiro.", e_too_many:"Muitas tentativas. Espere 10 minutos.", e_other:"Não foi possível falar com o servidor." },
};
const lang = (navigator.language || "en").toLowerCase().startsWith("pt") ? "pt" : "en";
const t = T[lang];
document.documentElement.lang = lang;
const $ = (id) => document.getElementById(id);
for (const el of document.querySelectorAll("[data-t]")) el.textContent = t[el.dataset.t];
let session = sessionStorage.getItem("ts-session") || "";
let first = false;
let data = null, current = sessionStorage.getItem("ts-vault") || "", tab = "devices", mode = "signin";
const explain = (e) => t["e_" + e.code] || t.e_other;

async function api(action, body) {
  const res = await fetch("admin/api/" + action, {
    method: body ? "POST" : "GET",
    headers: session ? { authorization: "Session " + session } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const out = await res.json();
  if (!res.ok) throw Object.assign(new Error(out.error), { code: out.error });
  if (out.session) { session = out.session; sessionStorage.setItem("ts-session", session); }
  return out;
}

// h("div.card", {onclick}, child, "text")
function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split(".");
  const el = document.createElement(name);
  if (cls.length) el.className = cls.join(" ");
  for (const [k, v] of Object.entries(props || {})) {
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k in el) el[k] = v; else el.setAttribute(k, v);
  }
  el.append(...kids.filter((k) => k !== null && k !== false && k !== undefined));
  return el;
}
const btn = (text, cls, onclick) => h("button" + cls, { type: "button", textContent: text, onclick });

// One dialog for every form and confirmation. fields: [{id,label,value,type,placeholder,hint}]
function ask({ title, text, fields = [], ok = t.save, danger = false, run }) {
  const d = $("dlg"), inputs = {};
  const err = h("p.err", { role: "alert" });
  const form = h("form", {
    onsubmit: async (ev) => {
      ev.preventDefault(); err.textContent = "";
      const values = {}; for (const k in inputs) values[k] = inputs[k].value;
      try { const after = await run(values); await refresh(); if (typeof after === "function") after(); else d.close(); }
      catch (e) { err.textContent = explain(e); }
    },
  }, h("h2", { textContent: title }), text ? h("p.soft", { textContent: text }) : null);
  for (const f of fields) {
    inputs[f.id] = h("input", { type: f.type || "text", value: f.value ?? "", placeholder: f.placeholder || "", autocomplete: f.type === "password" ? "new-password" : "off" });
    form.append(h("label", {}, f.label, inputs[f.id]));
    if (f.hint) form.append(h("p.soft.small", { textContent: f.hint }));
  }
  form.append(err, h("div.foot", {}, btn(t.cancel, ".plain", () => d.close()), h("button" + (danger ? ".danger" : ""), { type: "submit", textContent: ok })));
  d.replaceChildren(form);
  if (!d.open) d.showModal();
}

async function copy(text, el) {
  await navigator.clipboard.writeText(text);
  const old = el.textContent; el.textContent = t.copied; setTimeout(() => (el.textContent = old), 1500);
}
function share(code, url) {
  const d = $("dlg"), field = h("input", { readOnly: true, value: url });
  const msg = encodeURIComponent(t.message + url);
  d.replaceChildren(
    h("h2", { textContent: t.ready }), h("p.soft", { textContent: t.readyHelp }), field,
    h("div.share", {},
      btn(t.copy, "", (ev) => copy(url, ev.target)),
      h("a.btn.ghost", { href: "https://wa.me/?text=" + msg, target: "_blank", rel: "noopener noreferrer", textContent: "WhatsApp" }),
      h("a.btn.ghost", { href: "mailto:?subject=TandemSync&body=" + msg, textContent: t.email })),
    h("img.qr", { src: "entrar/" + encodeURIComponent(code) + "/qr.svg", alt: "QR code" }),
    h("p.small.soft", { textContent: t.s3t }),
    h("div.foot", {}, btn(t.close, ".plain", () => d.close())));
  if (!d.open) d.showModal();
}

const newVault = () => ask({
  title: t.createVault, ok: t.createVault, fields: [{ id: "name", label: t.vaultName, hint: t.vaultHint }],
  run: async ({ name }) => { await api("vault-create", { name: name.trim() }); current = name.trim(); },
});
const newInvite = (vault) => ask({
  title: t.add, text: t.vaults.replace(/s$/, "") + ": " + vault, ok: t.invite,
  fields: [{ id: "name", label: t.person, placeholder: t.personHint }, { id: "days", label: t.days, type: "number", value: "7" }],
  run: async ({ name, days }) => { const r = await api("invite", { vault, name, days }); tab = "invites"; return () => share(r.code, r.url); },
});

function ago(ms) {
  if (!ms) return t.never;
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 3) return t.now;
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
  const text = min < 60 ? rtf.format(-min, "minute") : min < 1440 ? rtf.format(-Math.round(min / 60), "hour") : rtf.format(-Math.round(min / 1440), "day");
  return t.seen + " " + text;
}
const count = (n, one, many) => n + " " + (n === 1 ? one : many);

function deviceRow(a) {
  const info = [ago(a.seen), a.device, a.version && t.version + " " + a.version].filter(Boolean).join(" · ");
  return h("div.item", {},
    h("div", {}, h("span.dot" + (a.seen && Date.now() - a.seen < 180000 ? ".on" : ""), {}), h("b", { textContent: a.name }), h("div.soft.small", { textContent: info })),
    h("div.actions", {},
      btn(t.rename, ".plain.mini", () => ask({ title: t.rename, fields: [{ id: "name", label: t.person, value: a.name }], run: ({ name }) => api("rename", { id: a.id, name }) })),
      btn(t.revoke, ".danger.mini", () => ask({ title: a.name, text: t.revokeAsk, ok: t.revoke, danger: true, run: () => api("revoke", { id: a.id }) }))));
}
function inviteRow(i) {
  const kind = { aberto: "open", usado: "used", expirado: "expired" }[i.status];
  const until = i.status === "usado" ? "" : t.until + " " + new Date(i.expiresAt).toLocaleDateString(lang);
  return h("div.item", {},
    h("div", {}, h("b", { textContent: i.name }), h("span.tag." + kind, { textContent: t[kind] }), h("div.soft.small", { textContent: until })),
    h("div.actions", {},
      i.url ? btn(t.send, ".mini", () => share(i.code, i.url)) : null,
      i.status !== "usado" ? btn(t.edit, ".plain.mini", () => ask({
        title: t.edit, fields: [{ id: "name", label: t.person, value: i.name }, { id: "days", label: t.newDays, type: "number" }],
        run: ({ name, days }) => api("invite-edit", { code: i.code, name, days }),
      })) : null,
      btn(t.del, ".danger.mini", () => ask({ title: i.name, ok: t.del, danger: true, run: () => api("invite-delete", { code: i.code }) }))));
}

function draw() {
  $("who").textContent = data.login;
  if (!data.vaults.some((v) => v.name === current)) current = data.vaults[0]?.name || "";
  sessionStorage.setItem("ts-vault", current);
  $("vaults").replaceChildren(
    ...data.vaults.map((v) => h("button.vault", { type: "button", "aria-current": String(v.name === current), onclick: () => { current = v.name; tab = "devices"; draw(); } },
      h("b", { textContent: v.name }), h("span", { textContent: count(v.accesses.length, t.device1, t.devices) + " · " + count(v.files, t.file1, t.files) }))),
    btn(t.newVault, ".ghost", newVault));
  const v = data.vaults.find((x) => x.name === current);
  const content = $("content");
  if (!v) {
    content.replaceChildren(h("div.card.empty", {}, h("h2", { textContent: t.noVault }), h("p", { textContent: t.noVaultHelp }), btn(t.createVault, "", newVault)));
    return;
  }
  const connected = v.accesses.length > 0, invited = connected || v.invites.length > 0;
  const step = (n, done, now, title, text) => h("div.step" + (done ? ".done" : now ? ".now" : ""), {}, h("b.n", { textContent: done ? "✓" : String(n) }), h("h3", { textContent: title }), h("div.soft.small", { textContent: text }));
  const guide = connected ? null : h("div.card", {}, h("h3", { textContent: t.how }), h("div.steps", {},
    step(1, true, false, t.s1, t.s1t), step(2, invited, !invited, t.s2, t.s2t), step(3, false, invited, t.s3, t.s3t)));
  const tabButton = (id, text, n) => h("button", { type: "button", role: "tab", "aria-selected": String(tab === id), textContent: text + " (" + n + ")", onclick: () => { tab = id; draw(); } });
  const stale = v.invites.some((i) => i.status !== "aberto");
  const list = tab === "devices"
    ? (v.accesses.length ? v.accesses.map(deviceRow) : [h("p.empty", { textContent: t.noDevices })])
    : (v.invites.length ? v.invites.map(inviteRow) : [h("p.empty", { textContent: t.noInvites })]);
  content.replaceChildren(
    h("div.card.head", {},
      h("div", {}, h("h2", { textContent: v.name }), h("div.soft.small", { textContent: count(v.files, t.file1, t.files) + (v.bytes ? " · " + (v.bytes / 1048576).toFixed(1) + " MB" : "") })),
      h("div.actions", {},
        !v.files && !v.accesses.length ? btn(t.deleteVault, ".danger", () => ask({ title: t.deleteVault, text: t.deleteVaultAsk + " “" + v.name + "”?", ok: t.del, danger: true, run: () => api("vault-delete", { name: v.name }) })) : null,
        " ", btn(t.add, "", () => newInvite(v.name)))),
    ...(guide ? [guide] : []),
    h("div.card", {}, h("div.tabs", { role: "tablist" }, tabButton("devices", t.tabDevices, v.accesses.length), tabButton("invites", t.tabInvites, v.invites.length)),
      ...list,
      tab === "invites" && stale ? h("p", {}, btn(t.clean, ".plain.mini", () => ask({ title: t.clean, ok: t.confirm, run: () => api("invite-clean", { vault: v.name }) }))) : null));
}

function showTemporary({ login, temporary }) {
  const d = $("dlg"), field = h("input", { readOnly: true, value: temporary });
  const text = location.origin + location.pathname + "\\n" + t.user + ": " + login + "\\n" + t.temp + ": " + temporary;
  d.replaceChildren(h("h2", { textContent: t.tempTitle }), h("p.soft", { textContent: t.tempHelp }), h("p", { textContent: login }), field,
    h("div.share", {}, btn(t.copy, "", (ev) => copy(text, ev.target)),
      h("a.btn.ghost", { href: "https://wa.me/?text=" + encodeURIComponent(text), target: "_blank", rel: "noopener noreferrer", textContent: "WhatsApp" }),
      h("a.btn.ghost", { href: "mailto:" + encodeURIComponent(login) + "?subject=TandemSync&body=" + encodeURIComponent(text), textContent: t.email })),
    h("div.foot", {}, btn(t.close, ".plain", () => d.close())));
  if (!d.open) d.showModal();
}
const givePassword = (action, login) => async () => { const r = await api(action, { login }); return () => showTemporary(r); };

function accountDialog() {
  const d = $("dlg");
  d.replaceChildren(h("h2", { textContent: t.account }), h("h3", { textContent: t.people }),
    ...data.users.map((u) => h("div.item", {}, h("span", { textContent: u }),
      u === data.login ? null : h("div.actions", {},
        btn(t.reset, ".plain.mini", () => ask({ title: u, text: t.resetAsk, ok: t.confirm, run: givePassword("user-reset", u) })),
        btn(t.remove, ".danger.mini", () => ask({ title: u, text: t.removeAsk, ok: t.remove, danger: true, run: () => api("user-remove", { login: u }) }))))),
    h("div.foot", {},
      btn(t.addPerson, ".ghost", () => ask({ title: t.addPerson, ok: t.addPerson, fields: [{ id: "login", label: t.user, type: "email" }], run: async ({ login }) => (await givePassword("user-add", login)()) })),
      btn(t.changePass, ".ghost", () => ask({ title: t.changePass, fields: [{ id: "current", label: t.current, type: "password" }, { id: "password", label: t.newPass, type: "password" }], run: (v) => api("password", v) })),
      btn(t.close, ".plain", () => d.close())));
  if (!d.open) d.showModal();
}

function gate(next, keep = false) {
  mode = next;
  if (!keep) { session = ""; sessionStorage.removeItem("ts-session"); }
  $("app").hidden = true; $("gate").hidden = false;
  const m = { signin: ["signInTitle", "signInHelp", "signIn"], change: ["changeTitle", "changeHelp", "recover"], recover: ["recoverTitle", "recoverHelp", "recover"] }[mode];
  $("gateTitle").textContent = t[m[0]]; $("gateHelp").textContent = t[first && mode === "signin" ? "firstHelp" : m[1]]; $("gateBtn").textContent = t[m[2]];
  // hidden fields must not be required, or the form refuses to send
  const show = (row, input, on) => { $(row).hidden = !on; $(input).required = on; };
  show("keyRow", "key", mode === "recover");
  show("userRow", "login", mode !== "change");
  show("repeatRow", "repeat", mode === "change");
  $("passLabel").textContent = mode === "signin" ? t.pass : t.newPass;
  $("password").autocomplete = mode === "signin" ? "current-password" : "new-password";
  $("forgot").hidden = mode === "change" || first; $("forgot").textContent = mode === "recover" ? t.back : t.forgot;
  $("gateErr").textContent = "";
}
async function refresh() {
  try { data = await api("state"); }
  catch (e) {
    if (e.code === "session") { $("dlg").close(); gate("signin"); return; }
    if (e.code === "must_change") { gate("change", true); return; }
    throw e;
  }
  $("gate").hidden = true; $("app").hidden = false;
  draw();
}
$("gateForm").addEventListener("submit", async (ev) => {
  ev.preventDefault(); $("gateErr").textContent = "";
  const password = $("password").value;
  try {
    if (mode === "change" && password !== $("repeat").value) throw Object.assign(new Error(), { code: "mismatch" });
    const action = { signin: "login", change: "password", recover: "recover" }[mode];
    const r = await api(action, { key: $("key").value, login: $("login").value, password });
    $("key").value = ""; $("password").value = ""; $("repeat").value = "";
    first = false;
    if (r.mustChange) gate("change", true); else await refresh();
  } catch (e) { $("gateErr").textContent = explain(e); }
});
$("forgot").addEventListener("click", () => gate(mode === "recover" ? "signin" : "recover"));
$("account").addEventListener("click", accountDialog);
$("out").addEventListener("click", async () => { try { await api("logout", {}); } catch {} gate("signin"); });
// Keeps "seen" and new devices current while the screen is open.
setInterval(() => { if (session && !$("app").hidden && !$("dlg").open && !document.hidden) refresh().catch(() => {}); }, 30000);
(async () => {
  if (session) return refresh();
  first = (await api("status")).setup;
  gate("signin");
})().catch(() => { gate("signin"); $("gateErr").textContent = t.e_other; });
</script>
</body>
</html>`;
}
