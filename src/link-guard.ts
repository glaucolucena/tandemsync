// Keeps one vault from being uploaded on top of another: before a folder syncs
// with a vault for the first time, what is here is compared with what is there.

export interface LinkFile {
	path: string;
	content: string | null;
	size: number;
}

export interface LocalFile {
	path: string;
	size: number;
	read(): Promise<string>;
}

export type LinkChoice = "cancel" | "replace" | "merge";

// Obsidian creates this in every new vault, so on its own it doesn't count.
const STARTER_FILES = new Set(["Welcome.md", "Bem-vindo.md"]);

const clean = (text: string) => text.replace(/\r/g, "").replace(/\0/g, "");

/**
 * True when it is safe to link without asking: nothing here, nothing there
 * (and this folder never belonged to another vault), or at least 80% of the
 * files here are already on the server with the same content.
 */
export async function sameVault(local: LocalFile[], remote: LinkFile[], linkedElsewhere: boolean): Promise<boolean> {
	const files = local.filter((f) => !STARTER_FILES.has(f.path));
	if (files.length === 0) return true;
	if (remote.length === 0) return !linkedElsewhere;
	const byPath = new Map(remote.map((r) => [r.path, r]));
	let same = 0;
	for (const file of files) {
		const other = byPath.get(file.path);
		if (!other) continue;
		if (other.content === null ? other.size === file.size : clean(other.content) === clean(await file.read())) same++;
	}
	return same * 5 >= files.length * 4;
}
