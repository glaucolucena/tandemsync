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
header { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; padding:14px max(20px, calc((100% - 1100px) / 2 + 20px)); border-bottom:1px solid var(--line); background:var(--card); }
header .right { display:flex; gap:8px; align-items:center; min-width:0; }
header .right button { flex:none; } #who { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; min-width:0; }
.dot.on { box-shadow:0 0 0 3px color-mix(in srgb, var(--good) 25%, transparent); }
.item > .who > svg.i.state-on { color:var(--good); } .item > .who > svg.i.state-off { color:var(--warn); }
nav .vault span.dot { display:inline-block; margin:0 0 0 8px; }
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
textarea { font:12px/1.5 ui-monospace, monospace; width:100%; color:var(--text); background:var(--bg); border:1px solid var(--line); border-radius:9px; padding:8px 10px; resize:vertical; white-space:pre; }
dialog { max-height:calc(100vh - 32px); }
select { font:inherit; width:100%; color:var(--text); background:var(--bg); border:1px solid var(--line); border-radius:9px; padding:10px 12px; }
svg.i { width:1.1em; height:1.1em; vertical-align:-.18em; flex:none; fill:none; stroke:currentColor; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round; }
svg.i + span { margin-left:7px; }
.brand { display:flex; align-items:center; gap:9px; } .brand svg.i { width:1.3em; height:1.3em; color:var(--accent); }
.areas { display:flex; gap:8px; max-width:1100px; margin:0 auto; padding:16px 20px 0; }
.areas button { background:var(--card); color:var(--soft); border-color:var(--line); }
.areas button[aria-selected=true] { background:var(--tint); color:var(--text); border-color:var(--accent); }
.item > .who { display:flex; gap:11px; align-items:flex-start; min-width:0; overflow-wrap:anywhere; } .item > .who > svg.i { margin-top:3px; color:var(--soft); }
.item select { width:auto; padding:5px 9px; font-size:13px; }
h2 { overflow-wrap:anywhere; }
@media (max-width:760px) {
  header { padding:10px 12px; } header #who { display:none; }
  .areas { padding:12px 12px 0; } .areas button { flex:1; }
  nav { flex-direction:row; overflow-x:auto; } nav button { flex:none; }
  .card { padding:14px; }
  .head .actions, .head .actions button { width:100%; } .head .actions { display:flex; flex-direction:column; gap:8px; }
  .item .actions { width:100%; } .item .actions > * { flex:1; }
  .tabs button { flex:1; padding:9px 4px; }
  dialog .foot > * { flex:1; }
  button.mini, .item select { min-height:40px; }
}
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
    <h1 class="brand" id="brand">TandemSync</h1>
    <div class="right"><span class="soft small" id="who"></span><button class="plain mini" id="account"></button><button class="plain mini" id="out"></button></div>
  </header>
  <div class="areas" id="areas" role="tablist"></div>
  <div class="layout">
    <nav id="vaults"></nav>
    <div class="stack" id="content"></div>
  </div>
</div>

<dialog id="dlg"></dialog>

<script nonce="${nonce}">
const T = {
  en: { personal:"Personal vaults", tabAi:"AI connections", aiAdd:"New AI connection", aiName:"Which assistant", aiNameHint:"For example: Claude web, Hermes", aiFolders:"Folders it can read (comma separated, * for everything)", aiExclude:"Folders it must not see (optional)", aiWrite:"Folder where it may create notes (optional)", aiWriteHint:"Empty: read only. It never changes or deletes notes, and it can read what is in this folder.", aiAvailable:"Folders in this vault:", aiWarn:"Everything it reads is sent to the company that runs that assistant.", aiCreate:"Create connection", aiNone:"No AI connection yet.", aiOff:"AI access is off on this server. Set MCP_ENABLED=1 and restart it.", aiReads:"reads", aiNot:"not", aiWrites:"creates in", aiReadOnly:"read only", aiInactive:"paused: its author is no longer an admin", aiRevokeAsk:"Remove this connection? The assistant loses access right away.", aiReady:"Connection ready", aiReadyHelp:"Copy it now: the token is not shown again.", aiWeb:"claude.ai: add a custom connector with this address and the request header below", aiHeader:"Header Authorization", aiUrl:"Address", aiHermes:"Hermes (config.yaml)", aiClaw:"OpenClaw", aiCode:"Claude Code", e_folders:"Check the folders: at least one, and none starting with a dot.", e_write:"The write folder is inside a hidden or excluded folder.", e_mcp_off:"AI access is off on this server.", shared:"Shared vaults", tabMembers:"Members", r_admin:"Admin", r_editor:"Editor", r_reader:"Read only", role:"Permission", rolesHelp:"Admin: manages members and devices. Editor: reads and writes. Read only: receives changes but sends nothing. A change takes effect when the device returns to Obsidian.", addMember:"Add member", leave:"Leave", leaveAsk:"Leave this vault? Your devices stop syncing it.", memberRemoveAsk:"Remove from this vault? Their devices stop syncing it right away.", share:"Share", shareAsk:"This vault becomes a shared one. You stay as admin and choose who else gets in.", unshare:"Make personal", unshareAsk:"This vault goes back to your personal ones.", noPersonal:"No personal vault yet", noPersonalHelp:"Only you can see what is in a personal vault.", noShared:"No shared vault yet", noSharedHelp:"A shared vault has members, each with their own permission.", assign:"Owner", forWho:"For which person", you:"you", kind:"Type", k_personal:"Personal: only you", k_shared:"Shared: with other people", key:"Setup key", user:"E-mail", repeat:"Repeat the new password", temp:"Temporary password", reset:"New temporary password", resetAsk:"Create a new temporary password for this person?", tempTitle:"Temporary password", tempHelp:"Send it to the person. It is shown only now, and has to be changed at the first access.", panel:"Screen", changeTitle:"Choose your password", changeHelp:"You signed in with a temporary password. Choose yours to continue.", pass:"Password", newPass:"New password (10 characters or more)", current:"Current password",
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
    people:"Accounts on this server", addPerson:"Add person", remove:"Remove", removeAsk:"Delete this account? Its devices stop syncing.", changePass:"Change my password", changed:"Password changed.",
    e_credentials:"Wrong user or password.", e_key:"Wrong setup key.", e_current:"The current password is wrong.", e_login:"Type a valid e-mail.", e_same:"Choose a password different from the temporary one.", e_self:"Not on your own account.", e_short:"The password needs 10 characters or more.", e_no_user:"There is no such e-mail.", e_mismatch:"The two passwords are different.", e_exists:"That name already exists.", e_vault:"The vault name takes letters, numbers, - and _ only.", e_name:"Fill in a name (up to 60 characters).", e_days:"Days must be between 1 and 90.", e_not_empty:"This vault still has notes or devices.", e_public_url:"Set PUBLIC_URL on the server first.", e_too_many:"Too many attempts. Wait 10 minutes.", e_other:"Could not reach the server.", e_forbidden:"You don’t have permission for that.", e_last_admin:"The vault needs at least one admin.", e_members:"Remove the other members first.", e_not_member:"That person is not in this vault.", e_role:"Choose a permission." },
  pt: { personal:"Cofre pessoal", tabAi:"Conexões de IA", aiAdd:"Nova conexão de IA", aiName:"Qual assistente", aiNameHint:"Por exemplo: Claude web, Hermes", aiFolders:"Pastas que ela lê (separadas por vírgula, * para tudo)", aiExclude:"Pastas que ela não pode ver (opcional)", aiWrite:"Pasta onde ela pode criar notas (opcional)", aiWriteHint:"Vazio: somente leitura. Ela nunca altera nem apaga notas, e lê o que estiver nesta pasta.", aiAvailable:"Pastas neste cofre:", aiWarn:"Tudo o que ela lê é enviado à empresa dona do assistente.", aiCreate:"Criar conexão", aiNone:"Nenhuma conexão de IA ainda.", aiOff:"O acesso de IA está desligado neste servidor. Defina MCP_ENABLED=1 e reinicie.", aiReads:"lê", aiNot:"exceto", aiWrites:"cria em", aiReadOnly:"somente leitura", aiInactive:"pausada: quem criou não é mais administrador", aiRevokeAsk:"Remover esta conexão? O assistente perde o acesso na hora.", aiReady:"Conexão pronta", aiReadyHelp:"Copie agora: o token não aparece de novo.", aiWeb:"claude.ai: adicione um conector personalizado com este endereço e o cabeçalho abaixo", aiHeader:"Cabeçalho Authorization", aiUrl:"Endereço", aiHermes:"Hermes (config.yaml)", aiClaw:"OpenClaw", aiCode:"Claude Code", e_folders:"Confira as pastas: ao menos uma, e nenhuma começando com ponto.", e_write:"A pasta de escrita está numa pasta oculta ou excluída.", e_mcp_off:"O acesso de IA está desligado neste servidor.", shared:"Cofres compartilhados", tabMembers:"Membros", r_admin:"Administrador", r_editor:"Editor", r_reader:"Somente leitura", role:"Permissão", rolesHelp:"Administrador: gerencia membros e aparelhos. Editor: lê e escreve. Somente leitura: recebe as mudanças, mas não envia nada. A mudança vale quando o aparelho volta ao Obsidian.", addMember:"Adicionar membro", leave:"Sair do cofre", leaveAsk:"Sair deste cofre? Seus aparelhos param de sincronizá-lo.", memberRemoveAsk:"Remover deste cofre? Os aparelhos da pessoa param de sincronizá-lo na hora.", share:"Compartilhar", shareAsk:"Este cofre passa a ser compartilhado. Você continua como administrador e escolhe quem mais entra.", unshare:"Tornar pessoal", unshareAsk:"Este cofre volta para os seus cofres pessoais.", noPersonal:"Nenhum cofre pessoal ainda", noPersonalHelp:"Só você vê o que está em um cofre pessoal.", noShared:"Nenhum cofre compartilhado ainda", noSharedHelp:"Um cofre compartilhado tem membros, cada um com sua permissão.", assign:"Dono", forWho:"Para qual pessoa", you:"você", kind:"Tipo", k_personal:"Pessoal: só você", k_shared:"Compartilhado: com outras pessoas", key:"Chave de instalação", user:"E-mail", repeat:"Repita a nova senha", temp:"Senha temporária", reset:"Nova senha temporária", resetAsk:"Gerar uma nova senha temporária para esta pessoa?", tempTitle:"Senha temporária", tempHelp:"Envie para a pessoa. Ela só aparece agora e precisa ser trocada no primeiro acesso.", panel:"Tela", changeTitle:"Escolha sua senha", changeHelp:"Você entrou com uma senha temporária. Escolha a sua para continuar.", pass:"Senha", newPass:"Nova senha (10 caracteres ou mais)", current:"Senha atual",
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
    people:"Contas deste servidor", addPerson:"Adicionar pessoa", remove:"Remover", removeAsk:"Apagar esta conta? Os aparelhos dela param de sincronizar.", changePass:"Trocar minha senha", changed:"Senha trocada.",
    e_credentials:"Usuário ou senha incorretos.", e_key:"Chave de instalação incorreta.", e_current:"A senha atual está errada.", e_login:"Digite um e-mail válido.", e_same:"Escolha uma senha diferente da temporária.", e_self:"Não na sua própria conta.", e_short:"A senha precisa de 10 caracteres ou mais.", e_no_user:"Esse e-mail não existe.", e_mismatch:"As duas senhas estão diferentes.", e_exists:"Esse nome já existe.", e_vault:"O nome do cofre só aceita letras, números, - e _.", e_name:"Preencha um nome (até 60 caracteres).", e_days:"Os dias devem estar entre 1 e 90.", e_not_empty:"Este cofre ainda tem notas ou aparelhos.", e_public_url:"Defina PUBLIC_URL no servidor primeiro.", e_too_many:"Muitas tentativas. Espere 10 minutos.", e_other:"Não foi possível falar com o servidor.", e_forbidden:"Você não tem permissão para isso.", e_last_admin:"O cofre precisa de ao menos um administrador.", e_members:"Remova os outros membros antes.", e_not_member:"Essa pessoa não está neste cofre.", e_role:"Escolha uma permissão." },
};
// Fixed drawings, never data: the only markup written as HTML.
const ICONS = {
  // the same drawings the plugin shows in Obsidian (Lucide, ISC licence)
  logo:'<path d="M3 12a9 9 0 0 1 9-9 9.8 9.8 0 0 1 6.7 2.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.8 9.8 0 0 1-6.7-2.7L3 16M8 16H3v5"/>',
  "cloud-check":'<path d="m17 15-5.5 5.5L9 18M5 17.7A7 7 0 1 1 15.7 10h1.8a4.5 4.5 0 0 1 1.5 8.7"/>',
  "cloud-off":'<path d="m2 2 20 20M5.8 5.8A7 7 0 0 0 9 19h8.5a4.5 4.5 0 0 0 1.3-.2M21.5 16.5A4.5 4.5 0 0 0 17.5 10h-1.8A7 7 0 0 0 10 5.1"/>',
  "wifi-off":'<path d="M12 20h.01M8.5 16.4a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 5.2-2.7M19 12.9a10 10 0 0 0-2-1.5M2 8.8a15 15 0 0 1 4.2-2.6M22 8.8a15 15 0 0 0-11.3-3.8M2 2l20 20"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  users:'<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3.5-5.5 7-5.5s7 2 7 5.5M16 5a3.5 3.5 0 0 1 0 6.5M18 15c2.5.6 4 2.3 4 5"/>',
  vault:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M12 9V7M12 17v-2"/>',
  laptop:'<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 20h20"/>',
  phone:'<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', edit:'<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
  send:'<path d="M21 3 3 10l7 3 3 8zM10 13l5-5"/>', copy:'<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h9"/>',
  out:'<path d="M10 4H5v16h5M15 8l5 4-5 4M20 12H9"/>', key:'<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M16 7l3 3"/>',
  lock:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
};
function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("class", "i"); svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = ICONS[name] || "";
  return svg;
}
const lang = (navigator.language || "en").toLowerCase().startsWith("pt") ? "pt" : "en";
const t = T[lang];
document.documentElement.lang = lang;
const $ = (id) => document.getElementById(id);
for (const el of document.querySelectorAll("[data-t]")) el.textContent = t[el.dataset.t];
let session = sessionStorage.getItem("ts-session") || "";
let first = false;
let data = null, current = sessionStorage.getItem("ts-vault") || "", area = sessionStorage.getItem("ts-area") || "personal", tab = "devices", mode = "signin";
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
const labelled = (ic, text) => [ic ? icon(ic) : null, h("span", { textContent: text })];
const btn = (text, cls, onclick, ic) => h("button" + cls, { type: "button", onclick }, ...labelled(ic, text));
const fill = (id, ic, text) => $(id).replaceChildren(...labelled(ic, text).filter(Boolean));
fill("brand", "logo", "TandemSync"); fill("account", "user", t.account); fill("out", "out", t.signOut);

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
    inputs[f.id] = f.options
      ? h("select", {}, ...f.options.map(([value, textContent]) => h("option", { value, textContent })))
      : h("input", { type: f.type || "text", value: f.value ?? "", placeholder: f.placeholder || "", autocomplete: f.type === "password" ? "new-password" : "off" });
    if (f.options && f.value) inputs[f.id].value = f.value;
    form.append(h("label", {}, f.label, inputs[f.id]));
    if (f.hint) form.append(h("p.soft.small", { textContent: f.hint }));
  }
  form.append(err, h("div.foot", {}, btn(t.cancel, ".plain", () => d.close()), h("button" + (danger ? ".danger" : ""), { type: "submit", textContent: ok })));
  d.replaceChildren(form);
  if (!d.open) d.showModal();
}

async function copy(text, el) {
  await navigator.clipboard.writeText(text);
  const span = el.querySelector("span"), old = span.textContent;
  span.textContent = t.copied; setTimeout(() => (span.textContent = old), 1500);
}
function share(code, url) {
  const d = $("dlg"), field = h("input", { readOnly: true, value: url });
  const msg = encodeURIComponent(t.message + url);
  d.replaceChildren(
    h("h2", { textContent: t.ready }), h("p.soft", { textContent: t.readyHelp }), field,
    h("div.share", {},
      btn(t.copy, "", (ev) => copy(url, ev.currentTarget), "copy"),
      h("a.btn.ghost", { href: "https://wa.me/?text=" + msg, target: "_blank", rel: "noopener noreferrer", textContent: "WhatsApp" }),
      h("a.btn.ghost", { href: "mailto:?subject=TandemSync&body=" + msg, textContent: t.email })),
    h("img.qr", { src: "entrar/" + encodeURIComponent(code) + "/qr.svg", alt: "QR code" }),
    h("p.small.soft", { textContent: t.s3t }),
    h("div.foot", {}, btn(t.close, ".plain", () => d.close())));
  if (!d.open) d.showModal();
}

const roleOptions = () => ["editor", "reader", "admin"].map((r) => [r, t["r_" + r]]);
const personOptions = (v) => v.members.map((m) => [m.login, m.login === data.login ? m.login + " (" + t.you + ")" : m.login]);
const newVault = () => ask({
  title: t.createVault, ok: t.createVault,
  fields: [{ id: "name", label: t.vaultName, hint: t.vaultHint }, { id: "shared", label: t.kind, value: area, options: [["personal", t.k_personal], ["shared", t.k_shared]] }],
  run: async ({ name, shared }) => { await api("vault-create", { name: name.trim(), shared }); current = name.trim(); area = shared; },
});
const newInvite = (v) => ask({
  title: t.add, text: v.name, ok: t.invite,
  fields: [{ id: "name", label: t.person, placeholder: t.personHint },
    ...(v.shared && v.role === "admin" ? [{ id: "user", label: t.forWho, value: data.login, options: personOptions(v) }] : []),
    { id: "days", label: t.days, type: "number", value: "7" }],
  run: async (values) => { const r = await api("invite", { vault: v.name, ...values }); tab = "invites"; return () => share(r.code, r.url); },
});
const newMember = (v) => ask({
  title: t.addMember, text: t.rolesHelp, ok: t.addMember,
  fields: [{ id: "login", label: t.user, type: "email" }, { id: "role", label: t.role, options: roleOptions() }],
  run: async (values) => { const r = await api("member-add", { vault: v.name, ...values }); tab = "members"; return r.temporary ? () => showTemporary(r) : undefined; },
});
const confirmThen = (title, text, ok, run, danger = true) => () => ask({ title, text, ok, danger, run });

function ago(ms) {
  if (!ms) return t.never;
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 3) return t.now;
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
  const text = min < 60 ? rtf.format(-min, "minute") : min < 1440 ? rtf.format(-Math.round(min / 60), "hour") : rtf.format(-Math.round(min / 1440), "day");
  return t.seen + " " + text;
}
const count = (n, one, many) => n + " " + (n === 1 ? one : many);

const row = (ic, main, ...actions) => h("div.item", {}, h("div.who", {}, icon(ic), h("div", {}, ...main)), h("div.actions", {}, ...actions));

const online = (a) => a.online || (a.seen > 0 && Date.now() - a.seen < 180000);
function deviceRow(a, v) {
  const owner = v.shared && a.user;
  const info = [owner, online(a) ? t.now : ago(a.seen), a.device, a.version && t.version + " " + a.version].filter(Boolean).join(" · ");
  const state = online(a) ? "cloud-check" : a.seen ? "wifi-off" : "cloud-off";
  const el = row(state,
    [h("span.dot" + (online(a) ? ".on" : ""), {}), h("b", { textContent: a.name }), h("div.soft.small", { textContent: info })],
    v.shared && v.role === "admin" ? btn(t.assign, ".plain.mini", () => ask({ title: a.name, fields: [{ id: "user", label: t.forWho, value: a.user || data.login, options: personOptions(v) }], run: ({ user }) => api("assign", { id: a.id, user }) }), "user") : null,
    btn(t.rename, ".plain.mini", () => ask({ title: t.rename, fields: [{ id: "name", label: t.person, value: a.name }], run: ({ name }) => api("rename", { id: a.id, name }) }), "edit"),
    btn(t.revoke, ".danger.mini", confirmThen(a.name, t.revokeAsk, t.revoke, () => api("revoke", { id: a.id })), "trash"));
  const mark = el.querySelector(".who > svg");
  mark.classList.add(online(a) ? "state-on" : a.seen ? "state-off" : "state-none");
  return el;
}
function inviteRow(i, v) {
  const kind = { aberto: "open", usado: "used", expirado: "expired" }[i.status];
  const until = i.status === "usado" ? "" : t.until + " " + new Date(i.expiresAt).toLocaleDateString(lang);
  return row("mail",
    [h("b", { textContent: i.name }), h("span.tag." + kind, { textContent: t[kind] }), h("div.soft.small", { textContent: [v.shared && i.user, until].filter(Boolean).join(" · ") })],
    i.url ? btn(t.send, ".mini", () => share(i.code, i.url), "send") : null,
    i.status !== "usado" ? btn(t.edit, ".plain.mini", () => ask({
      title: t.edit, fields: [{ id: "name", label: t.person, value: i.name }, { id: "days", label: t.newDays, type: "number" }],
      run: ({ name, days }) => api("invite-edit", { code: i.code, name, days }),
    }), "edit") : null,
    btn(t.del, ".danger.mini", confirmThen(i.name, "", t.del, () => api("invite-delete", { code: i.code })), "trash"));
}
function memberRow(m, v) {
  const self = m.login === data.login, admin = v.role === "admin";
  const select = h("select", { "aria-label": t.role, onchange: async (ev) => {
    try { await api("member-role", { vault: v.name, login: m.login, role: ev.target.value }); }
    catch (e) { ask({ title: t.role, text: explain(e), ok: t.close, run: async () => {} }); }
    await refresh();
  } }, ...roleOptions().map(([value, textContent]) => h("option", { value, textContent })));
  select.value = m.role;
  return row("user",
    [h("b", { textContent: m.login }), self ? h("span.tag", { textContent: t.you }) : null, h("div.soft.small", { textContent: t["r_" + m.role] })],
    admin ? select : null,
    admin && data.owner && !self ? btn(t.reset, ".plain.mini", () => ask({ title: m.login, text: t.resetAsk, ok: t.confirm, run: givePassword("user-reset", m.login) }), "key") : null,
    self || admin ? btn(self ? t.leave : t.revoke, ".danger.mini", confirmThen(m.login, self ? t.leaveAsk : t.memberRemoveAsk, self ? t.leave : t.revoke, () => api("member-remove", { vault: v.name, login: m.login })), self ? "out" : "trash") : null);
}

let opened = false; // once per sign-in: don't leave someone looking at an empty area
function draw() {
  $("who").textContent = data.login;
  if (!opened && data.vaults.length && !data.vaults.some((v) => v.shared === (area === "shared"))) area = data.vaults[0].shared ? "shared" : "personal";
  opened = true;
  const mine = data.vaults.filter((v) => v.shared === (area === "shared"));
  if (!mine.some((v) => v.name === current)) current = mine[0]?.name || "";
  sessionStorage.setItem("ts-vault", current); sessionStorage.setItem("ts-area", area);
  $("areas").replaceChildren(...["personal", "shared"].map((id) => h("button", {
    type: "button", role: "tab", "aria-selected": String(area === id), onclick: () => { area = id; tab = "devices"; draw(); },
  }, ...labelled(id === "shared" ? "users" : "lock", t[id] + " (" + data.vaults.filter((v) => v.shared === (id === "shared")).length + ")"))));
  $("vaults").replaceChildren(
    ...mine.map((v) => h("button.vault", { type: "button", "aria-current": String(v.name === current), onclick: () => { current = v.name; tab = "devices"; draw(); } },
      icon("vault"), h("b", { textContent: " " + v.name }), v.accesses.some(online) ? h("span.dot.on", { title: t.now }) : null, h("span", { textContent: (v.shared ? t["r_" + v.role] + " · " : "") + count(v.files, t.file1, t.files) }))),
    btn(t.newVault.replace("+ ", ""), ".ghost", newVault, "plus"));
  const v = mine.find((x) => x.name === current);
  const content = $("content");
  if (!v) {
    const shared = area === "shared";
    content.replaceChildren(h("div.card.empty", {}, h("h2", { textContent: shared ? t.noShared : t.noPersonal }), h("p", { textContent: shared ? t.noSharedHelp : t.noPersonalHelp }), btn(t.createVault, "", newVault, "plus")));
    return;
  }
  const admin = v.role === "admin";
  if ((tab === "members" && !v.shared) || (tab === "ai" && !admin)) tab = "devices";
  const connected = v.accesses.length > 0, invited = connected || v.invites.length > 0;
  const step = (n, done, now, title, text) => h("div.step" + (done ? ".done" : now ? ".now" : ""), {}, h("b.n", { textContent: done ? "✓" : String(n) }), h("h3", { textContent: title }), h("div.soft.small", { textContent: text }));
  const guide = connected ? null : h("div.card", {}, h("h3", { textContent: t.how }), h("div.steps", {},
    step(1, true, false, t.s1, t.s1t), step(2, invited, !invited, t.s2, t.s2t), step(3, false, invited, t.s3, t.s3t)));
  const tabButton = (id, ic, text, n) => h("button", { type: "button", role: "tab", "aria-selected": String(tab === id), onclick: () => { tab = id; draw(); } }, ...labelled(ic, text + " (" + n + ")"));
  const stale = v.invites.some((i) => i.status !== "aberto");
  const or = (items, empty) => (items.length ? items : [h("p.empty", { textContent: empty })]);
  const list = tab === "ai" ? [...(data.mcpEnabled ? [] : [h("p.soft", { textContent: t.aiOff })]), ...or(v.ai.map((c) => aiRow(c, v)), t.aiNone)]
    : tab === "members" ? v.members.map((m) => memberRow(m, v))
    : tab === "devices" ? or(v.accesses.map((a) => deviceRow(a, v)), t.noDevices)
    : or(v.invites.map((i) => inviteRow(i, v)), t.noInvites);
  const alone = v.members.every((m) => m.login === data.login);
  content.replaceChildren(
    h("div.card.head", {},
      h("div", {}, h("h2", { textContent: v.name }), h("div.soft.small", { textContent: (v.shared ? t["r_" + v.role] + " · " : "") + count(v.files, t.file1, t.files) + (v.bytes ? " · " + (v.bytes / 1048576).toFixed(1) + " MB" : "") })),
      h("div.actions", {},
        admin && !v.files && !v.accesses.length ? btn(t.deleteVault, ".danger", confirmThen(t.deleteVault, t.deleteVaultAsk + " “" + v.name + "”?", t.del, () => api("vault-delete", { name: v.name })), "trash") : null,
        " ", admin && !v.shared ? btn(t.share, ".ghost", confirmThen(t.share, t.shareAsk, t.share, async () => { await api("vault-share", { name: v.name }); area = "shared"; tab = "members"; }, false), "users") : null,
        admin && v.shared && alone ? btn(t.unshare, ".ghost", confirmThen(t.unshare, t.unshareAsk, t.confirm, async () => { await api("vault-unshare", { name: v.name }); area = "personal"; }, false), "lock") : null,
        " ", btn(t.add, "", () => newInvite(v), "plus"))),
    ...(guide ? [guide] : []),
    h("div.card", {}, h("div.tabs", { role: "tablist" },
      tabButton("devices", "laptop", t.tabDevices, v.accesses.length), tabButton("invites", "mail", t.tabInvites, v.invites.length),
      v.shared ? tabButton("members", "users", t.tabMembers, v.members.length) : null,
      admin ? tabButton("ai", "key", t.tabAi, v.ai.length) : null),
      ...list,
      tab === "ai" && data.mcpEnabled ? h("p", {}, btn(t.aiAdd, ".ghost.mini", () => newAi(v), "plus")) : null,
      tab === "members" && admin ? h("p", {}, btn(t.addMember, ".ghost.mini", () => newMember(v), "plus")) : null,
      tab === "invites" && stale && admin ? h("p", {}, btn(t.clean, ".plain.mini", () => ask({ title: t.clean, ok: t.confirm, run: () => api("invite-clean", { vault: v.name }) }), "trash")) : null));
}

const newAi = (v) => ask({
  title: t.aiAdd, text: t.aiWarn, ok: t.aiCreate,
  fields: [{ id: "name", label: t.aiName, placeholder: t.aiNameHint },
    { id: "folders", label: t.aiFolders, hint: v.folders.length ? t.aiAvailable + " " + v.folders.join(", ") : "" },
    { id: "exclude", label: t.aiExclude },
    { id: "write", label: t.aiWrite, hint: t.aiWriteHint }],
  run: async (values) => { const r = await api("ai-create", { vault: v.name, ...values }); tab = "ai"; return () => showAi(r); },
});
function showAi({ url, token }) {
  const d = $("dlg"), bearer = "Bearer " + token;
  const block = (title, value) => [h("h3", { textContent: title }), h("textarea", { readOnly: true, value, rows: value.split("\\n").length, spellcheck: false }),
    h("div.share", {}, btn(t.copy, ".ghost.mini", (ev) => copy(value, ev.currentTarget), "copy"))];
  d.replaceChildren(h("h2", { textContent: t.aiReady }), h("p.soft", { textContent: t.aiReadyHelp }),
    h("p.small.soft", { textContent: t.aiWeb }), ...block(t.aiUrl, url), ...block(t.aiHeader, bearer),
    ...block(t.aiHermes, ["mcp_servers:", "  tandemsync:", '    url: "' + url + '"', "    headers:", '      Authorization: "' + bearer + '"'].join("\\n")),
    ...block(t.aiClaw, JSON.stringify({ mcp: { servers: { tandemsync: { url, transport: "streamable-http", headers: { Authorization: bearer } } } } }, null, 2)),
    ...block(t.aiCode, 'claude mcp add --transport http tandemsync ' + url + ' --header "Authorization: ' + bearer + '"'),
    h("div.foot", {}, btn(t.close, ".plain", () => d.close())));
  if (!d.open) d.showModal();
}
function aiRow(c, v) {
  const info = [t.aiReads + " " + c.folders.join(", "), c.exclude.length ? t.aiNot + " " + c.exclude.join(", ") : "", c.write ? t.aiWrites + " " + c.write : t.aiReadOnly, c.active ? ago(c.seen) : t.aiInactive];
  return row("key", [h("b", { textContent: c.name }), h("div.soft.small", { textContent: info.filter(Boolean).join(" · ") })],
    btn(t.revoke, ".danger.mini", confirmThen(c.name, t.aiRevokeAsk, t.revoke, () => api("ai-revoke", { vault: v.name, id: c.id })), "trash"));
}

function showTemporary({ login, temporary }) {
  const d = $("dlg"), field = h("input", { readOnly: true, value: temporary });
  const text = location.origin + location.pathname + "\\n" + t.user + ": " + login + "\\n" + t.temp + ": " + temporary;
  d.replaceChildren(h("h2", { textContent: t.tempTitle }), h("p.soft", { textContent: t.tempHelp }), h("p", { textContent: login }), field,
    h("div.share", {}, btn(t.copy, "", (ev) => copy(text, ev.currentTarget), "copy"),
      h("a.btn.ghost", { href: "https://wa.me/?text=" + encodeURIComponent(text), target: "_blank", rel: "noopener noreferrer", textContent: "WhatsApp" }),
      h("a.btn.ghost", { href: "mailto:" + encodeURIComponent(login) + "?subject=TandemSync&body=" + encodeURIComponent(text), textContent: t.email })),
    h("div.foot", {}, btn(t.close, ".plain", () => d.close())));
  if (!d.open) d.showModal();
}
const givePassword = (action, login) => async () => { const r = await api(action, { login }); return () => showTemporary(r); };

function accountDialog() {
  const d = $("dlg");
  d.replaceChildren(h("h2", { textContent: t.account }), h("p.soft", { textContent: data.login }),
    ...(data.owner ? [h("h3", { textContent: t.people }), ...data.users.map((u) => row("user", [h("span", { textContent: u })],
      u === data.login ? null : btn(t.reset, ".plain.mini", () => ask({ title: u, text: t.resetAsk, ok: t.confirm, run: givePassword("user-reset", u) }), "key"),
      u === data.login ? null : btn(t.remove, ".danger.mini", confirmThen(u, t.removeAsk, t.remove, () => api("user-remove", { login: u })), "trash")))] : []),
    h("div.foot", {},
      data.owner ? btn(t.addPerson, ".ghost", () => ask({ title: t.addPerson, ok: t.addPerson, fields: [{ id: "login", label: t.user, type: "email" }], run: async ({ login }) => (await givePassword("user-add", login)()) }), "plus") : null,
      btn(t.changePass, ".ghost", () => ask({ title: t.changePass, fields: [{ id: "current", label: t.current, type: "password" }, { id: "password", label: t.newPass, type: "password" }], run: (v) => api("password", v) }), "key"),
      btn(t.close, ".plain", () => d.close())));
  if (!d.open) d.showModal();
}

function gate(next, keep = false) {
  mode = next;
  opened = false;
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
