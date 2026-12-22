import { test } from "node:test";
import assert from "node:assert/strict";
import { sameVault } from "../src/link-guard";

const local = (entries: [string, string][]) =>
	entries.map(([path, text]) => ({ path, size: text.length, read: async () => text }));
const remote = (entries: [string, string][]) => entries.map(([path, content]) => ({ path, content, size: content.length }));

test("link: an empty folder or a fresh Obsidian vault links without asking", async () => {
	assert.equal(await sameVault([], remote([["a.md", "1"]]), true), true);
	assert.equal(await sameVault(local([["Welcome.md", "oi"]]), remote([["a.md", "1"]]), false), true);
});

test("link: a first upload is fine, unless the folder belonged to another vault", async () => {
	assert.equal(await sameVault(local([["a.md", "1"]]), [], false), true);
	assert.equal(await sameVault(local([["a.md", "1"]]), [], true), false);
});

test("link: a copy of the same vault is recognised, line endings aside", async () => {
	const files = local([["a.md", "um\n"], ["b.md", "dois"], ["c.md", "3"], ["d.md", "4"], ["novo.md", "x"]]);
	assert.equal(await sameVault(files, remote([["a.md", "um\r\n"], ["b.md", "dois"], ["c.md", "3"], ["d.md", "4"]]), false), true);
});

test("link: another vault with the same template names is stopped", async () => {
	const files = local([["_leia-me.md", "pessoal"], ["guia.md", "pessoal"], ["diario.md", "x"]]);
	assert.equal(await sameVault(files, remote([["_leia-me.md", "empresa"], ["guia.md", "empresa"]]), false), false);
});

test("link: a folder with two vaults mixed together is stopped", async () => {
	const files = local([["empresa1.md", "a"], ["empresa2.md", "b"], ["diario.md", "x"]]);
	assert.equal(await sameVault(files, remote([["empresa1.md", "a"], ["empresa2.md", "b"]]), false), false);
});
