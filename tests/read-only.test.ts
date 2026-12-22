import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEngine } from "./helpers";
import { hashString } from "../src/utils";

type Any = any;

test("a read-only access receives notes and never sends, edits or deletes", async () => {
	const ctx = makeEngine();
	ctx.any.host.connection.readOnly = true;
	const put = (path: string) => ctx.server.put({ path, content: "hi", device_id: "phone" });
	put("kept.md");
	const gone = put("deleted-here.md");
	ctx.vault.set("mine.md", "only on this device");
	ctx.any.state.set("deleted-here.md", { h: hashString("hi"), lm: 1, ls: 2, ru: gone.updated_at });

	await ctx.engine.fullSync({ silent: true });
	await ctx.engine.deleteRemote("kept.md");
	await ctx.engine.pushPath("mine.md", { force: true });
	await ctx.engine.snapshot("kept.md", "changed");

	assert.equal(ctx.vault.text("kept.md"), "hi");
	assert.equal(ctx.vault.text("deleted-here.md"), "hi", "a local delete is undone");
	assert.equal(ctx.vault.text("mine.md"), "only on this device", "local notes stay local");
	const rows: Any[] = [...ctx.server.rows.values()];
	assert.deepEqual(rows.map((r) => r.path).sort(), ["deleted-here.md", "kept.md"]);
	assert.ok(rows.every((r) => !r.deleted && r.content === "hi"));
});
