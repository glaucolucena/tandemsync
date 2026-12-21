// Página que a pessoa convidada abre (/entrar/<código>): explica os passos e entrega a conexão ao Obsidian.
// Não contém o token: ele só é criado quando a pessoa aperta o botão (POST /v1/invite/redeem).
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const both = (pt, en) => `<span data-l="pt">${pt}</span><span data-l="en">${en}</span>`;

function installStep({ mode, bratRepo, downloads }) {
  if (mode === "store") {
    return both(
      "No Obsidian, abra <b>Configurações → Plugins da comunidade → Procurar</b>, busque por <b>TandemSync</b>, instale e ative.",
      "In Obsidian open <b>Settings → Community plugins → Browse</b>, search for <b>TandemSync</b>, install and enable it.");
  }
  if (mode === "brat" && bratRepo) {
    return both(
      `Instale o plugin <b>BRAT</b> (Plugins da comunidade → Procurar). Abra o BRAT, escolha <b>Add beta plugin</b>, cole <code>${esc(bratRepo)}</code> e ative o <b>TandemSync</b>. Funciona no computador e no celular.`,
      `Install the <b>BRAT</b> plugin (Community plugins → Browse). Open BRAT, choose <b>Add beta plugin</b>, paste <code>${esc(bratRepo)}</code> and enable <b>TandemSync</b>. Works on desktop and phone.`);
  }
  const zip = downloads ? `<p class="files"><a class="dl" href="/baixar/tandemsync.zip" download>${both("Baixar o plugin (tandemsync.zip)", "Download the plugin (tandemsync.zip)")}</a></p>` : "";
  return both(
    `Este passo é feito uma vez, no computador:
     <ol class="sub"><li>Baixe o arquivo abaixo.</li>
     <li>No Obsidian, abra <b>Configurações → Plugins da comunidade</b> e clique em <b>Ativar plugins da comunidade</b>.</li>
     <li>Abra a pasta do seu cofre: clique com o botão direito em qualquer nota e escolha <b>Mostrar no explorador de arquivos</b> (ou <b>Reveal in Finder</b> no Mac).</li>
     <li>Entre na pasta <code>.obsidian</code> (ela é oculta: no Windows ative <b>Exibir → Itens ocultos</b>; no Mac use <b>Cmd+Shift+.</b>; no Linux <b>Ctrl+H</b>), depois em <code>plugins</code> (crie a pasta se não existir).</li>
     <li>Extraia o arquivo baixado ali. No fim deve existir <code>.obsidian/plugins/tandemsync/main.js</code>.</li>
     <li>Volte ao Obsidian, feche e abra de novo, e ative o <b>TandemSync</b> em Plugins da comunidade.</li></ol>
     No celular esta instalação ainda não é possível: peça ao administrador.`,
    `Do this once, on a computer:
     <ol class="sub"><li>Download the file below.</li>
     <li>In Obsidian open <b>Settings → Community plugins</b> and click <b>Turn on community plugins</b>.</li>
     <li>Open your vault folder: right-click any note and choose <b>Show in system explorer</b> (<b>Reveal in Finder</b> on Mac).</li>
     <li>Go into the <code>.obsidian</code> folder (it is hidden: on Windows turn on <b>View → Hidden items</b>; on Mac press <b>Cmd+Shift+.</b>; on Linux <b>Ctrl+H</b>), then into <code>plugins</code> (create it if missing).</li>
     <li>Extract the downloaded file there. In the end <code>.obsidian/plugins/tandemsync/main.js</code> must exist.</li>
     <li>Back in Obsidian, close and reopen it, and enable <b>TandemSync</b> under Community plugins.</li></ol>
     On a phone this install is not possible yet: ask the administrator.`) + zip;
}

export function renderInvitePage({ code, state, invite, nonce, config }) {
  const ok = state === "valid";
  const msg = {
    invalid: both("Este convite não existe. Confira o endereço que você recebeu.", "This invitation does not exist. Check the address you were given."),
    expired: both("Este convite expirou. Peça um novo ao administrador.", "This invitation has expired. Ask the administrator for a new one."),
    used: both("Este convite já foi usado. Cada convite vale para um aparelho; peça outro ao administrador.", "This invitation was already used. Each one works for a single device; ask the administrator for another."),
  };
  const who = invite ? `<p class="who">${both("Convite para", "Invitation for")} <b>${esc(invite.name)}</b> · ${both("cofre", "vault")} <b>${esc(invite.tenant)}</b></p>` : "";
  const body = ok ? `
    ${who}
    <ol>
      <li><h2>${both("Instale o Obsidian", "Install Obsidian")}</h2>
        <p>${both("Se ainda não tem, baixe em", "If you do not have it yet, get it at")} <a href="https://obsidian.md/download" rel="noopener">obsidian.md/download</a>.</p></li>
      <li><h2>${both("Instale o plugin TandemSync", "Install the TandemSync plugin")}</h2><div class="body">${installStep(config)}</div></li>
      <li><h2>${both("Conecte este aparelho", "Connect this device")}</h2>
        <p>${both("Aperte o botão: o Obsidian abre e a conexão é feita sozinha.", "Press the button: Obsidian opens and connects by itself.")}</p>
        <button id="open" type="button">${both("Abrir no Obsidian", "Open in Obsidian")}</button>
        <div id="result" hidden>
          <p>${both("Se o Obsidian não abriu, copie o código abaixo e cole em <b>Configurações → TandemSync → Connection code</b>.", "If Obsidian did not open, copy the code below and paste it in <b>Settings → TandemSync → Connection code</b>.")}</p>
          <input id="link" readonly><button id="copy" type="button" class="ghost">${both("Copiar", "Copy")}</button>
        </div>
        <p id="err" class="err" hidden></p></li>
    </ol>
    <aside class="tip">${both(
      "<b>Dica:</b> se este aparelho já tem uma cópia das suas notas, comece de um cofre <b>vazio</b>. Assim ele baixa tudo do servidor e não cria cópias duplicadas.",
      "<b>Tip:</b> if this device already has its own copy of your notes, start from an <b>empty</b> vault so it downloads everything from the server instead of creating duplicates.")}</aside>
    <figure><img src="/entrar/${esc(code)}/qr.svg" alt="QR" width="140" height="140">
      <figcaption>${both("Quer fazer no celular? Aponte a câmera para abrir esta página nele.", "Want to do this on a phone? Point its camera here to open this page on it.")}</figcaption></figure>` :
    `<p class="bad">${msg[state] ?? msg.invalid}</p>`;

  return `<!doctype html><html lang="pt"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>TandemSync</title>
<style nonce="${nonce}">
:root{color-scheme:light dark;--bg:#fff;--fg:#1c1e21;--mut:#5f6368;--card:#f4f5f7;--acc:#6c5ce7;--line:#dcdfe4}
@media(prefers-color-scheme:dark){:root{--bg:#16171a;--fg:#e8e9eb;--mut:#a0a4ab;--card:#202226;--line:#33363c}}
*{box-sizing:border-box}body{margin:0;font:16px/1.55 system-ui,sans-serif;background:var(--bg);color:var(--fg)}
main{max-width:640px;margin:0 auto;padding:28px 20px 60px}h1{margin:0 0 4px;font-size:28px}h1 small{color:var(--acc)}
.sub{color:var(--mut);margin:0 0 20px}.who{background:var(--card);padding:10px 14px;border-radius:10px;border:1px solid var(--line)}
ol{padding-left:0;list-style:none;counter-reset:s}li{counter-increment:s;position:relative;padding:0 0 18px 48px}
li::before{content:counter(s);position:absolute;left:0;top:0;width:34px;height:34px;border-radius:50%;background:var(--acc);color:#fff;display:grid;place-items:center;font-weight:700}
h2{font-size:18px;margin:4px 0 4px}p{margin:6px 0}code{background:var(--card);padding:1px 6px;border-radius:5px;word-break:break-all}
button{font:inherit;background:var(--acc);color:#fff;border:0;border-radius:10px;padding:11px 20px;cursor:pointer;margin-top:6px}button:disabled{opacity:.6}
button.ghost{background:transparent;color:var(--acc);border:1px solid var(--acc);margin-left:6px}
input{font:13px ui-monospace,monospace;width:100%;padding:9px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--fg);margin-top:6px}
.tip{background:var(--card);border-left:4px solid var(--acc);padding:10px 14px;border-radius:8px}.bad,.err{color:#d63031;font-weight:600}
.files a.dl{display:inline-block;background:var(--acc);color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none;font-weight:600}ol.sub{padding-left:18px;list-style:decimal;margin:6px 0}ol.sub li{counter-increment:none;padding:2px 0 2px 4px}ol.sub li::before{content:none}figure{margin:22px 0 0;display:flex;gap:14px;align-items:center;color:var(--mut);font-size:14px}figure img{background:#fff;border-radius:8px;padding:6px}
[data-l]{display:none}html[lang=pt] [data-l=pt],html[lang=en] [data-l=en]{display:inline}.body{margin:6px 0}
</style></head><body><main>
<h1>Tandem<small>Sync</small></h1><p class="sub">${both("Sincronização em tempo real das suas notas do Obsidian.", "Real-time sync for your Obsidian notes.")}</p>
${body}
</main>
<script nonce="${nonce}">
const ql=new URLSearchParams(location.search).get("lang");document.documentElement.lang=ql==="pt"||ql==="en"?ql:/^pt/i.test(navigator.language||"")?"pt":"en";
const $=(i)=>document.getElementById(i);const open=$("open");
if(open){
 const show=(l)=>{$("link").value=l;$("result").hidden=false};
 open.onclick=async()=>{open.disabled=true;$("err").hidden=true;
  try{const r=await fetch("/v1/invite/redeem",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({code:${JSON.stringify(code)}})});
   const j=await r.json();if(!r.ok)throw new Error(j.error||"erro");show(j.link);location.href=j.link;}
  catch(e){$("err").textContent=(document.documentElement.lang==="pt"?"Não foi possível: ":"Could not do it: ")+e.message;$("err").hidden=false}
  open.disabled=false};
 $("copy").onclick=async()=>{const i=$("link");i.select();try{await navigator.clipboard.writeText(i.value)}catch{document.execCommand("copy")}};
}
</script></body></html>`;
}
