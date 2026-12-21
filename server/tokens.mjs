// Leitura e gravação do arquivo de acessos (token -> { tenant, name }), usado pelo servidor e pelo admin.
import fs from "node:fs";
import path from "node:path";

export const loadTokens = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return {}; } };

// Grava de forma atômica (arquivo temporário + rename) e só o dono lê.
export function saveTokens(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1), { mode: 0o600 });
  fs.renameSync(tmp, file);
}
