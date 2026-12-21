// Código de conexão: um único texto com o endereço do servidor e o token, para a pessoa colar (ou clicar) em vez de preencher dois campos.
// Formatos aceitos:
//   obsidian://tandemsync?server=https%3A%2F%2Fsync.exemplo.com&token=abc...   (link que abre o Obsidian)
//   https://sync.exemplo.com|abc...                                       (forma curta, para colar)
export interface ConnectionCode {
	server: string;
	token: string;
}

const TOKEN_RE = /^[A-Za-z0-9_-]{8,200}$/;

export function normalizeServer(raw: string): string | null {
	try {
		const u = new URL(raw.trim());
		if (u.protocol !== "https:" && u.protocol !== "http:") return null;
		return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, "")}`;
	} catch {
		return null;
	}
}

export function parseConnectionCode(input: string): ConnectionCode | null {
	const text = input.trim();
	if (!text) return null;

	let server: string | null = null;
	let token = "";

	if (/^(obsidian|tandemsync):\/\//i.test(text)) {
		try {
			const u = new URL(text);
			server = normalizeServer(u.searchParams.get("server") ?? "");
			token = (u.searchParams.get("token") ?? "").trim();
		} catch {
			return null;
		}
	} else {
		const i = text.lastIndexOf("|");
		if (i < 0) return null;
		server = normalizeServer(text.slice(0, i));
		token = text.slice(i + 1).trim();
	}

	if (!server || !TOKEN_RE.test(token)) return null;
	return { server, token };
}

export function makeConnectionLink(code: ConnectionCode): string {
	const q = new URLSearchParams({ server: code.server, token: code.token });
	return `obsidian://tandemsync?${q.toString()}`;
}
