// The management screen. Data from the server is only ever written with textContent.
export function renderAdminPage({ nonce }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>TandemSync admin</title>
<style nonce="${nonce}">
:root { --bg:#f6f5fb; --card:#fff; --text:#1d1b26; --soft:#6b6779; --line:#e4e1ee; --accent:#6d4aff; --bad:#c0362c; }
@media (prefers-color-scheme: dark) { :root { --bg:#15141b; --card:#1e1d27; --text:#eceaf4; --soft:#a19db3; --line:#32303f; --accent:#9b85ff; --bad:#ff8579; } }
* { box-sizing: border-box; }
body { margin:0; background:var(--bg); color:var(--text); font:15px/1.5 system-ui, sans-serif; }
main { max-width:900px; margin:0 auto; padding:24px 16px 60px; }
h1 { font-size:22px; margin:0 0 16px; } h2 { font-size:16px; margin:0 0 12px; }
section { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:18px; margin-bottom:16px; }
[hidden] { display:none !important; }
form { display:flex; flex-wrap:wrap; gap:10px; align-items:end; }
label { display:flex; flex-direction:column; gap:4px; font-size:13px; color:var(--soft); flex:1 1 150px; }
input { font:inherit; color:var(--text); background:var(--bg); border:1px solid var(--line); border-radius:8px; padding:8px 10px; }
button, a.btn { font:inherit; border:1px solid var(--accent); background:var(--accent); color:#fff; border-radius:8px; padding:8px 14px; cursor:pointer; text-decoration:none; }
button.ghost, a.btn.ghost { background:transparent; color:var(--accent); }
button.danger { background:transparent; border-color:var(--bad); color:var(--bad); }
.scroll { overflow-x:auto; }
table { width:100%; border-collapse:collapse; }
th, td { text-align:left; padding:8px 6px; border-top:1px solid var(--line); vertical-align:middle; }
th { font-size:12px; color:var(--soft); font-weight:600; border-top:0; }
td.act { text-align:right; white-space:nowrap; }
td.act > * { margin-left:6px; padding:4px 10px; font-size:13px; }
#new { margin-top:14px; border-top:1px solid var(--line); padding-top:14px; }
#new input { width:100%; margin-bottom:10px; }
.row { display:flex; gap:8px; flex-wrap:wrap; }
.err { color:var(--bad); } .soft { color:var(--soft); }
header { display:flex; justify-content:space-between; align-items:center; }
</style>
</head>
<body>
<main>
<header><h1>TandemSync</h1><button id="out" class="ghost" type="button" hidden data-t="signOut"></button></header>

<section id="login">
  <form id="loginForm">
    <label><span data-t="password"></span><input id="password" type="password" autocomplete="current-password" required></label>
    <button data-t="signIn"></button>
  </form>
  <p class="err" id="loginErr" role="alert"></p>
</section>

<div id="app" hidden>
  <section>
    <h2 data-t="invite"></h2>
    <form id="inviteForm">
      <label><span data-t="person"></span><input id="name" maxlength="60" required></label>
      <label><span data-t="vault"></span><input id="vault" list="vaultList" pattern="[A-Za-z0-9_\\-]{1,40}" required><datalist id="vaultList"></datalist></label>
      <label><span data-t="days"></span><input id="days" type="number" min="1" max="90" value="7" required></label>
      <button data-t="create"></button>
    </form>
    <p class="err" id="inviteErr" role="alert"></p>
    <div id="new" hidden>
      <p data-t="send"></p>
      <input id="url" readonly>
      <div class="row">
        <button type="button" id="copy" data-t="copy"></button>
        <a class="btn ghost" id="whats" target="_blank" rel="noopener noreferrer">WhatsApp</a>
        <a class="btn ghost" id="mail" data-t="email"></a>
      </div>
    </div>
  </section>
  <section><h2 data-t="invites"></h2><div class="scroll"><table id="invites"></table></div></section>
  <section><h2 data-t="accesses"></h2><div class="scroll"><table id="accesses"></table></div></section>
  <section><h2 data-t="devices"></h2><div class="scroll"><table id="devices"></table></div></section>
</div>
</main>
<script nonce="${nonce}">
const T = {
  en: { password:"Admin password", signIn:"Sign in", signOut:"Sign out", invite:"Invite a device", person:"Person and device", vault:"Vault", days:"Valid for (days)", create:"Create invitation", send:"Send this address to the person. It works once, for one device.", copy:"Copy", copied:"Copied", email:"E-mail", message:"Your TandemSync invitation: ", invites:"Invitations", accesses:"Accesses", devices:"Devices seen", status:"Status", until:"Until", version:"Plugin version", seen:"Last seen", files:"files", remove:"Delete", revoke:"Revoke", confirmRevoke:"Revoke this access? The device stops syncing: ", confirmRemove:"Delete this invitation? ", empty:"Nothing here yet", open:"open", used:"used", expired:"expired", wrong:"Wrong password.", tooMany:"Too many attempts. Wait 10 minutes.", invalid:"Check the fields. The vault name takes letters, numbers, - and _ only.", noUrl:"Set PUBLIC_URL on the server to create invitations.", failed:"Could not reach the server." },
  pt: { password:"Senha de administrador", signIn:"Entrar", signOut:"Sair", invite:"Convidar um aparelho", person:"Pessoa e aparelho", vault:"Cofre", days:"Validade (dias)", create:"Criar convite", send:"Envie este endereço para a pessoa. Vale uma vez, para um aparelho.", copy:"Copiar", copied:"Copiado", email:"E-mail", message:"Seu convite do TandemSync: ", invites:"Convites", accesses:"Acessos", devices:"Aparelhos vistos", status:"Situação", until:"Até", version:"Versão do plugin", seen:"Visto por último", files:"arquivos", remove:"Apagar", revoke:"Revogar", confirmRevoke:"Revogar este acesso? O aparelho para de sincronizar: ", confirmRemove:"Apagar este convite? ", empty:"Nada por aqui ainda", open:"aberto", used:"usado", expired:"expirado", wrong:"Senha incorreta.", tooMany:"Muitas tentativas. Espere 10 minutos.", invalid:"Confira os campos. O nome do cofre só aceita letras, números, - e _.", noUrl:"Defina PUBLIC_URL no servidor para criar convites.", failed:"Não foi possível falar com o servidor." },
};
const t = T[(navigator.language || "en").toLowerCase().startsWith("pt") ? "pt" : "en"];
const STATUS = { aberto: t.open, usado: t.used, expirado: t.expired };
const $ = (id) => document.getElementById(id);
for (const el of document.querySelectorAll("[data-t]")) el.textContent = t[el.dataset.t];
let auth = sessionStorage.getItem("ts-admin") || "";
const b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));

async function api(action, body) {
  const res = await fetch("admin/api/" + action, {
    method: body ? "POST" : "GET",
    headers: { authorization: "Admin " + auth },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error), { code: data.error });
  return data;
}
const explain = (e) => ({ password: t.wrong, too_many: t.tooMany, public_url: t.noUrl, vault: t.invalid, name: t.invalid, days: t.invalid }[e.code] || t.failed);

function cell(row, text, tag = "td") { const c = document.createElement(tag); c.textContent = text; row.append(c); return c; }
function button(text, cls, onClick) { const b = document.createElement("button"); b.type = "button"; b.className = cls; b.textContent = text; b.addEventListener("click", onClick); return b; }
function table(id, heads, items, fill) {
  const el = $(id); el.replaceChildren();
  if (!items.length) { const r = el.insertRow(); cell(r, t.empty).className = "soft"; return; }
  const head = el.insertRow(); for (const h of heads) cell(head, h, "th");
  for (const item of items) fill(el.insertRow(), item);
}
async function act(action, body) { try { await api(action, body); } catch (e) { alert(explain(e)); } await refresh(); }

async function refresh() {
  const s = await api("state");
  $("login").hidden = true; $("app").hidden = false; $("out").hidden = false;
  $("vaultList").replaceChildren(...s.vaults.map((v) => { const o = document.createElement("option"); o.value = v.name; o.label = v.files + " " + t.files; return o; }));
  table("invites", [t.person, t.vault, t.status, t.until, ""], s.invites, (r, i) => {
    cell(r, i.name); cell(r, i.tenant); cell(r, STATUS[i.status]); cell(r, i.expires);
    const a = cell(r, ""); a.className = "act";
    if (i.url) a.append(button(t.copy, "ghost", (ev) => copy(i.url, ev.target)));
    a.append(button(t.remove, "danger", () => { if (confirm(t.confirmRemove + i.name)) act("uninvite", { code: i.code }); }));
  });
  table("accesses", [t.person, t.vault, ""], s.accesses, (r, x) => {
    cell(r, x.name); cell(r, x.vault);
    const a = cell(r, ""); a.className = "act";
    a.append(button(t.revoke, "danger", () => { if (confirm(t.confirmRevoke + x.name)) act("revoke", { id: x.id }); }));
  });
  table("devices", [t.person, t.vault, t.version, t.seen], s.devices, (r, d) => {
    cell(r, d.name); cell(r, d.vault); cell(r, d.version); cell(r, d.seen ? new Date(d.seen).toLocaleString() : "");
  });
}
async function copy(text, btn) {
  await navigator.clipboard.writeText(text);
  const old = btn.textContent; btn.textContent = t.copied; setTimeout(() => (btn.textContent = old), 1500);
}
async function signIn() {
  try { await refresh(); sessionStorage.setItem("ts-admin", auth); $("loginErr").textContent = ""; }
  catch (e) { auth = ""; sessionStorage.removeItem("ts-admin"); $("loginErr").textContent = explain(e); }
}
$("loginForm").addEventListener("submit", (ev) => { ev.preventDefault(); auth = b64($("password").value); $("password").value = ""; signIn(); });
$("out").addEventListener("click", () => { sessionStorage.removeItem("ts-admin"); location.reload(); });
$("copy").addEventListener("click", (ev) => copy($("url").value, ev.target));
$("inviteForm").addEventListener("submit", async (ev) => {
  ev.preventDefault(); $("inviteErr").textContent = "";
  try {
    const r = await api("invite", { name: $("name").value, vault: $("vault").value, days: $("days").value });
    $("url").value = r.url;
    $("whats").href = "https://wa.me/?text=" + encodeURIComponent(t.message + r.url);
    $("mail").href = "mailto:?subject=TandemSync&body=" + encodeURIComponent(t.message + r.url);
    $("new").hidden = false; $("name").value = "";
    await refresh();
  } catch (e) { $("inviteErr").textContent = explain(e); }
});
if (auth) signIn();
</script>
</body>
</html>`;
}
