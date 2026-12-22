import { App, getLanguage, Modal, Setting } from "obsidian";
import type { LinkChoice } from "./link-guard";

export interface LinkQuestion {
	folder: string;
	vault: string;
	localCount: number;
	remoteCount: number;
}

// Only one question at a time: an older one is closed, which counts as "cancel".
let current: Modal | null = null;

export function askLink(app: App, q: LinkQuestion): Promise<LinkChoice> {
	current?.close();
	return new Promise((resolve) => {
		current = new LinkModal(app, q, resolve);
		current.open();
	});
}

function texts(q: LinkQuestion, pt: boolean) {
	return pt
		? {
				title: "Atenção: parece ser outro cofre",
				body: [
					`Esta pasta ("${q.folder}") tem ${q.localCount} arquivos. O cofre "${q.vault}" no servidor tem ${q.remoteCount}, e eles não batem.`,
					"Nada foi enviado nem baixado. Se o código for do cofre errado, cancele.",
				],
				cancel: "Cancelar (recomendado)",
				replaceName: "Substituir os arquivos deste aparelho",
				replaceDesc: `Os ${q.localCount} arquivos daqui vão para a lixeira do cofre (.trash) e o conteúdo de "${q.vault}" é baixado. O servidor não muda.`,
				replace: "Substituir",
				mergeName: "Juntar os dois",
				mergeDesc: `Envia os arquivos daqui para "${q.vault}", para todos que usam esse cofre. Digite ${q.vault} para liberar.`,
				merge: "Juntar",
			}
		: {
				title: "Careful: this looks like a different vault",
				body: [
					`This folder ("${q.folder}") has ${q.localCount} files. The vault "${q.vault}" on the server has ${q.remoteCount}, and they don't match.`,
					"Nothing was uploaded or downloaded. If the code belongs to the wrong vault, cancel.",
				],
				cancel: "Cancel (recommended)",
				replaceName: "Replace the files on this device",
				replaceDesc: `The ${q.localCount} files here go to the vault trash (.trash) and "${q.vault}" is downloaded. The server is not changed.`,
				replace: "Replace",
				mergeName: "Merge both",
				mergeDesc: `Uploads the files here into "${q.vault}", for everyone who uses it. Type ${q.vault} to unlock.`,
				merge: "Merge",
			};
}

class LinkModal extends Modal {
	private choice: LinkChoice = "cancel";

	constructor(
		app: App,
		private q: LinkQuestion,
		private resolve: (choice: LinkChoice) => void,
	) {
		super(app);
	}

	onOpen(): void {
		const t = texts(this.q, getLanguage().startsWith("pt"));
		const pick = (choice: LinkChoice) => {
			this.choice = choice;
			this.close();
		};
		this.setTitle(t.title);
		for (const line of t.body) this.contentEl.createEl("p", { text: line });

		if (this.q.remoteCount > 0) {
			new Setting(this.contentEl)
				.setName(t.replaceName)
				.setDesc(t.replaceDesc)
				.addButton((b) => b.setButtonText(t.replace).setDestructive().onClick(() => pick("replace")));
		}

		let typed = "";
		let mergeBtn: { setDisabled(v: boolean): unknown } | null = null;
		new Setting(this.contentEl)
			.setName(t.mergeName)
			.setDesc(t.mergeDesc)
			.addText((input) =>
				input.setPlaceholder(this.q.vault).onChange((v) => {
					typed = v.trim();
					mergeBtn?.setDisabled(typed !== this.q.vault);
				}),
			)
			.addButton((b) => {
				b.setButtonText(t.merge).setDisabled(true).onClick(() => {
					if (typed === this.q.vault) pick("merge");
				});
				mergeBtn = b;
			});

		new Setting(this.contentEl).addButton((b) => b.setButtonText(t.cancel).setCta().onClick(() => this.close()));
	}

	onClose(): void {
		this.contentEl.empty();
		this.resolve(this.choice);
	}
}
