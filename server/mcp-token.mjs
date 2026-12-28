// Tokens for the MCP endpoint (see mcp.mjs).
//   node mcp-token.mjs create <tenant> <name> --folders a,b [--exclude a/x] [--write a/inbox]
//   node mcp-token.mjs set-write <name> <folder>   (no folder: read only again)
//   node mcp-token.mjs list
//   node mcp-token.mjs revoke <name>
// --folders "*" means the whole vault.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { allowed, hashToken, loadMcpTokens } from "./mcp.mjs";

const FILE = process.env.MCP_TOKENS_FILE ?? path.join(process.env.DATA_DIR ?? "./data", "mcp-tokens.json");
const [cmd, ...args] = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i < 0 ? [] : String(args[i + 1] ?? "").split(",").map((s) => s.trim().replace(/^\/+|\/+$/g, "")).filter(Boolean);
};
const save = (data) => {
  const tmp = FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1), { mode: 0o600 });
  fs.renameSync(tmp, FILE);
};
const tokens = loadMcpTokens(FILE);

// The write folder has to be one the token can also read.
const checkWrite = (grant) => {
  if (grant.write && !allowed(grant, `${grant.write}/nota.md`)) { console.error("a pasta de escrita precisa estar dentro das pastas liberadas"); process.exit(1); }
};

if (cmd === "set-write") {
  const grant = Object.values(tokens).find((t) => t.name === args[0]);
  if (!grant) { console.error("token não encontrado"); process.exit(1); }
  grant.write = String(args[1] ?? "").replace(/^\/+|\/+$/g, "") || undefined;
  checkWrite(grant);
  save(tokens);
  console.log(grant.write ? `pode criar notas em ${grant.write}` : "somente leitura");
} else if (cmd === "create") {
  const [tenant, name] = args;
  const folders = flag("--folders");
  if (!tenant || !name || name.startsWith("--") || !folders.length) {
    console.error("uso: create <tenant> <name> --folders a,b [--exclude a/x]");
    process.exit(1);
  }
  if (Object.values(tokens).some((t) => t.name === name)) { console.error(`já existe um token "${name}"`); process.exit(1); }
  const token = crypto.randomBytes(32).toString("base64url");
  tokens[hashToken(token)] = { tenant, name, folders, exclude: flag("--exclude"), write: flag("--write")[0], createdAt: new Date().toISOString() };
  checkWrite(tokens[hashToken(token)]);
  save(tokens);
  console.log(`Authorization: Bearer ${token}\nGuarde agora: o token não é mostrado de novo.`);
} else if (cmd === "list") {
  for (const t of Object.values(tokens)) console.log(`${t.name}  cofre=${t.tenant}  pastas=${t.folders}  fora=${t.exclude ?? []}  escreve=${t.write ?? "-"}  ${t.createdAt}`);
} else if (cmd === "revoke") {
  const keys = Object.keys(tokens).filter((k) => tokens[k].name === args[0]);
  if (!keys.length) { console.error("token não encontrado"); process.exit(1); }
  for (const k of keys) delete tokens[k];
  save(tokens);
  console.log("revogado");
} else {
  console.error("comandos: create, set-write, list, revoke");
  process.exit(1);
}
