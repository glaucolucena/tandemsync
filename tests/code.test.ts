import { test } from "node:test";
import assert from "node:assert/strict";
import { makeConnectionLink, parseConnectionCode } from "../src/code";

const TOKEN = "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6";

test("o link gerado volta igual ao ser lido", () => {
	const link = makeConnectionLink({ server: "https://sync.exemplo.com", token: TOKEN });
	assert.match(link, /^obsidian:\/\/tandemsync\?/);
	assert.deepEqual(parseConnectionCode(link), { server: "https://sync.exemplo.com", token: TOKEN });
});

test("aceita a forma curta servidor|token, com espaços e barra final", () => {
	assert.deepEqual(parseConnectionCode(`  https://sync.exemplo.com/|${TOKEN}  `), { server: "https://sync.exemplo.com", token: TOKEN });
});

test("mantém porta e caminho do servidor", () => {
	assert.equal(parseConnectionCode(`http://192.168.0.5:8080|${TOKEN}`)?.server, "http://192.168.0.5:8080");
	assert.equal(parseConnectionCode(`https://exemplo.com/sync|${TOKEN}`)?.server, "https://exemplo.com/sync");
});

test("recusa o que não é código", () => {
	for (const bad of ["", "   ", "olá", "https://sync.exemplo.com", "ftp://x.com|" + TOKEN, "https://x.com|curto", "https://x.com|token com espaço aqui", "obsidian://tandemsync?server=https://x.com", "obsidian://tandemsync?token=" + TOKEN, "javascript:alert(1)|" + TOKEN]) {
		assert.equal(parseConnectionCode(bad), null, bad);
	}
});

