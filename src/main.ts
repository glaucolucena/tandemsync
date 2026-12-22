import { sameVault, LinkFile } from "./link-guard";
import { askLink } from "./link-modal";
import { DB_TABLE } from "./schema";
import type { RemoteClient } from "./remote";
import { Menu, Notice, Plugin, TAbstractFile, TFile, TFolder, normalizePath } from "obsidian";
import {
	DEFAULT_SETTINGS,
	TOKEN_SECRET_ID,
	TandemSyncSettings,
	defaultDeviceName,
	isBinary,
} from "./settings";
import { TandemSyncSettingTab } from "./settings-tab";
import { Connection, ConnectionState } from "./connection";
import { SyncEngine } from "./sync";
import { LiveManager } from "./live/manager";
import { liveExtension } from "./live/binding";
import { StatusBar, StatusInfo } from "./status";
import { DeletedFilesModal, HistoryModal } from "./history";
import { parseConnectionCode, ConnectionCode } from "./code";
import { errorMessage, randomId } from "./utils";
import { confirmAction } from "./confirm";

const DEVICE_ID_KEY = "tandemsync-device-id";

export default class TandemSyncPlugin extends Plugin {
	settings: TandemSyncSettings = { ...DEFAULT_SETTINGS };
	connection!: Connection;
	sync!: SyncEngine;
	live!: LiveManager;

	private statusBar: StatusBar | null = null;
	private ribbonEl: HTMLElement | null = null;
	private statusTimer: number | null = null;
	private servicesRunning = false;
	private startedOnce = false;
	private unloaded = false;
	private settingTab: TandemSyncSettingTab | null = null;

	get pluginDir(): string {
		return normalizePath(this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`);
	}

	async onload(): Promise<void> {
		await this.loadSettings();

		this.connection = new Connection({
			settings: this.settings,
			getToken: () => this.getToken(),
			allowVault: (client, vaultId) => this.allowVault(client, vaultId),
		});
		this.sync = new SyncEngine({
			app: this.app,
			settings: this.settings,
			connection: this.connection,
			saveSettings: () => this.saveSettings(),
			onActivity: () => this.queueStatus(),
			pluginDir: this.pluginDir,
			version: this.manifest.version,
		});
		this.live = new LiveManager({
			app: this.app,
			settings: this.settings,
			connection: this.connection,
			sync: this.sync,
			onPeersChanged: () => this.queueStatus(),
		});
		this.sync.live = this.live;

		this.registerEditorExtension(liveExtension(this.live));

		const statusEl = this.addStatusBarItem();
		this.statusBar = new StatusBar(statusEl);
		this.registerDomEvent(statusEl, "click", (evt) => this.openMenu(evt));

		this.ribbonEl = this.addRibbonIcon("refresh-cw", "TandemSync", (evt) => this.openMenu(evt));
		this.ribbonEl.toggle(this.settings.showRibbonIcon);

		this.settingTab = new TandemSyncSettingTab(this.app, this);
		this.addSettingTab(this.settingTab);
		this.registerCommands();
		this.registerFileMenu();

		this.register(this.connection.onChange((state) => this.onConnectionChange(state)));
		this.renderStatus();

		this.app.workspace.onLayoutReady(() => {
			if (this.unloaded) return;
			this.registerVaultEvents();
			this.registerResumeEvents();
			this.registerEvent(this.app.workspace.on("active-leaf-change", () => this.queueStatus()));
			void this.boot();
		});
	}

	onunload(): void {
		this.unloaded = true;
		this.stopServices();
		this.connection.dispose();
		this.settingTab?.dispose();
		if (this.statusTimer !== null) {
			window.clearTimeout(this.statusTimer);
			this.statusTimer = null;
		}
	}

	private async boot(): Promise<void> {
		await this.sync.loadState();
		if (this.unloaded) return;
		if (this.isConfigured()) await this.connection.connect();
	}

	async allowVault(client: RemoteClient, vaultId: string): Promise<boolean> {
		const key = `${this.settings.serverUrl.replace(/\/+$/, "")}|${vaultId}`;
		const linked = this.settings.linkedVault;
		if (linked === key) return true;
		// Devices that were already syncing before this check existed.
		const already = !linked && this.settings.vaultId === vaultId && this.settings.lastSyncTime > 0;
		let replace: TFile[] = [];
		if (!already) {
			const remote: LinkFile[] = [];
			for (let from = 0; ; from += 500) {
				const { data, error } = await client
					.from(DB_TABLE)
					.select("path,content,size,deleted")
					.eq("vault_id", vaultId)
					.order("id")
					.range(from, from + 499);
				if (error) throw new Error(error.message);
				const page = (data ?? []) as (LinkFile & { deleted: boolean })[];
				remote.push(...page.filter((r) => !r.deleted));
				if (page.length < 500) break;
			}
			const files = this.app.vault.getFiles().filter((f) => !this.sync.shouldSkip(f.path));
			const local = files.map((f) => ({ path: f.path, size: f.stat.size, read: () => this.app.vault.cachedRead(f) }));
			if (!(await sameVault(local, remote, linked !== ""))) {
				const choice = await askLink(this.app, {
					folder: this.app.vault.getName(),
					vault: vaultId,
					localCount: files.length,
					remoteCount: remote.length,
				});
				if (choice === "cancel") return false;
				if (choice === "replace") replace = files;
			}
		}
		// The code may have been swapped while the question was on screen.
		if (this.unloaded || this.connection.client !== client) return false;
		for (const file of replace) await this.app.vault.trash(file, false);
		this.settings.vaultId = vaultId;
		this.settings.linkedVault = key;
		await this.saveSettings();
		await this.sync.loadState();
		if (!already) {
			// Nothing from before may be read as "deleted here".
			this.sync.discardPending();
			await this.sync.forgetState();
		}
		return true;
	}

	isConfigured(): boolean {
		const s = this.settings;
		return Boolean(s.serverUrl && this.getToken());
	}

	async loadSettings(): Promise<void> {
		const raw = ((await this.loadData()) ?? {}) as Partial<TandemSyncSettings>;
		Object.assign(this.settings, DEFAULT_SETTINGS, raw);
		let changed = false;

		// The device id lives in local storage, not data.json, so copying the
		// plugin folder to another device can't make two devices share one.
		const storedId: unknown = this.app.loadLocalStorage(DEVICE_ID_KEY);
		if (typeof storedId === "string" && storedId) {
			this.settings.deviceId = storedId;
			this.app.saveLocalStorage(DEVICE_ID_KEY, storedId);
		} else {
			this.settings.deviceId = randomId(16);
			this.app.saveLocalStorage(DEVICE_ID_KEY, this.settings.deviceId);
		}
		if (raw.deviceId) changed = true;
		if (!this.settings.deviceName) {
			this.settings.deviceName = defaultDeviceName();
			changed = true;
		}

		if (this.settings.platformExcludedPaths.includes("workspace.json")) {
			this.settings.platformExcludedPaths = this.settings.platformExcludedPaths.filter((p) => p !== "workspace.json");
			this.settings.syncWorkspace = true;
			changed = true;
		}

		if (changed) await this.saveSettings();
	}

	async saveSettings(): Promise<void> {
		const data: Partial<TandemSyncSettings> = { ...this.settings };
		delete data.deviceId;
		await this.saveData(data);
	}

	getToken(): string {
		const id = this.settings.tokenSecret;
		return id ? (this.app.secretStorage.getSecret(id) ?? "") : "";
	}

	get isSetUp(): boolean {
		return this.connection.ready && this.settings.vaultId !== "" && this.settings.lastSyncTime > 0;
	}

	async forgetSecrets(): Promise<void> {
		const ok = await confirmAction(this.app, {
			title: "Forget this connection",
			body: [
				"This removes the server address and the token saved on this device, and signs you out.",
				"Your notes and the data on the server are not touched. You'll need a new connection code to sync again.",
			],
			confirmText: "Forget it",
			destructive: true,
		});
		if (!ok) return;
		await this.signOut();
		if (this.settings.tokenSecret === TOKEN_SECRET_ID) this.app.secretStorage.setSecret(TOKEN_SECRET_ID, "");
		this.settings.tokenSecret = "";
		this.settings.serverUrl = "";
		this.settings.vaultId = "";
		await this.saveSettings();
		this.settingTab?.refresh();
	}

	// Called with a code pasted in settings, or from an obsidian://tandemsync link.
	async applyConnectionCode(input: string | ConnectionCode): Promise<boolean> {
		const code = typeof input === "string" ? parseConnectionCode(input) : input;
		if (!code) {
			new Notice("TandemSync: that code doesn't look right. Paste the whole link or code you were given.", 8000);
			return false;
		}
		const changed = code.server !== this.settings.serverUrl || code.token !== this.getToken();
		if (changed) {
			await this.connection.signOut();
			this.app.secretStorage.setSecret(TOKEN_SECRET_ID, code.token);
			this.settings.tokenSecret = TOKEN_SECRET_ID;
			this.settings.serverUrl = code.server;
			// The server names the vault that belongs to this token; it is filled in again on connect.
			this.settings.vaultId = "";
			this.settings.lastSyncTime = 0;
			await this.saveSettings();
		}
		const ok = await this.connect();
		this.settingTab?.refresh();
		return ok;
	}

	async forgetLocalState(): Promise<void> {
		const ok = await confirmAction(this.app, {
			title: "Forget this device's sync index",
			body: [
				"The plugin forgets what it last synced on this device, then compares every file with the server again.",
				"Nothing is deleted. Files that differ are kept, and anything missing on either side is copied over.",
			],
			confirmText: "Forget and sync",
		});
		if (!ok) return;
		await this.sync.forgetState();
		new Notice("TandemSync: sync index cleared");
		if (this.connection.ready) await this.sync.fullSync();
	}

	async clearDeletedOnServer(): Promise<void> {
		const ok = await confirmAction(this.app, {
			title: "Clear deleted files from the server",
			body: [
				`This removes the records of deleted files for the vault "${this.settings.vaultId}", along with their old versions.`,
				"Files that exist on your devices are not touched. You won't be able to restore these deleted notes afterwards.",
			],
			confirmText: "Clear them",
			destructive: true,
		});
		if (!ok) return;
		try {
			const n = await this.sync.purgeDeleted();
			new Notice(`TandemSync: cleared ${n} deleted file${n === 1 ? "" : "s"} from the server`);
		} catch (err) {
			new Notice(`TandemSync: could not clear deleted files. ${errorMessage(err)}`, 10000);
		}
	}

	async startOver(): Promise<void> {
		const vaultId = this.settings.vaultId;
		const ok = await confirmAction(this.app, {
			title: "Start over from this device",
			body: [
				`This deletes everything stored on the server for the vault "${vaultId}": notes, attachments and version history. Then this device uploads its files again.`,
				"Files on this device stay as they are. Turn off the plugin on your other devices first, and turn it back on once this device is done.",
			],
			confirmText: "Delete and start over",
			destructive: true,
			typeToConfirm: vaultId,
		});
		if (!ok) return;
		const wasRunning = this.servicesRunning;
		this.stopServices();
		try {
			const n = await this.sync.wipeVault();
			new Notice(`TandemSync: removed ${n} files from the server. Uploading this device's files now.`, 8000);
		} catch (err) {
			new Notice(`TandemSync: could not clear the server. ${errorMessage(err)}`, 10000);
		}
		if (wasRunning && !this.unloaded) {
			this.startServices();
			void this.sync.fullSync();
		}
	}

	async onSettingChanged(key: string): Promise<void> {
		switch (key) {
			case "vaultId": {
				const wasRunning = this.servicesRunning;
				if (wasRunning) this.stopServices();
				await this.sync.loadState();
				if (wasRunning && !this.unloaded) this.startServices();
				break;
			}
			case "syncIntervalMinutes":
				if (this.servicesRunning) this.sync.startAutoSync();
				break;
			case "syncConfigFolder":
				if (this.servicesRunning) this.sync.startConfigWatcher();
				break;
			case "liveEditing":
			case "deviceName":
				this.live.disable();
				if (this.servicesRunning) this.live.enable();
				break;
			case "showCursors":
			case "showPresence":
				this.live.refreshUi();
				break;
			case "showRibbonIcon":
				this.ribbonEl?.toggle(this.settings.showRibbonIcon);
				break;
		}
		this.queueStatus();
	}

	async connect(): Promise<boolean> {
		this.stopServices();
		await this.connection.signOut();
		if (this.unloaded) return false;
		return this.connection.connect(true);
	}

	async signOut(): Promise<void> {
		this.stopServices();
		await this.connection.signOut();
		if (!this.unloaded) new Notice("TandemSync: signed out");
	}

	private onConnectionChange(state: ConnectionState): void {
		if (this.unloaded) return;
		if (state === "online") this.startServices();
		else if (state === "signed-out") this.stopServices();
		this.queueStatus();
		this.settingTab?.refresh();
	}

	private startServices(): void {
		if (this.unloaded || !this.connection.ready) return;
		if (!this.settings.vaultId && this.connection.userId) {
			// The token already belongs to one vault on the server, so its name is the vault ID.
			this.settings.vaultId = this.connection.userId;
			void this.saveSettings();
		}
		if (!this.settings.vaultId) {
			new Notice("Sync: connected, but the server did not name a vault.", 8000);
			return;
		}
		if (this.servicesRunning) {
			this.sync.startRealtime();
			this.live.resync();
			void this.sync.fetchChanges();
			this.sync.scheduleFlush(0);
			return;
		}
		this.servicesRunning = true;
		this.sync.startRealtime();
		this.sync.startConfigWatcher();
		this.sync.startAutoSync();
		this.live.enable();

		const first = !this.startedOnce;
		this.startedOnce = true;
		if (first && this.settings.syncOnStartup) void this.sync.fullSync({ silent: true });
		else void this.sync.fetchChanges();
		this.sync.scheduleFlush(0);
	}

	private stopServices(): void {
		this.servicesRunning = false;
		this.live.disable();
		this.sync.stop();
	}

	private registerResumeEvents(): void {
		const doc = activeDocument;
		this.registerDomEvent(doc, "visibilitychange", () => {
			if (doc.visibilityState === "visible") void this.onResume();
			else {
				if (this.servicesRunning) void this.sync.flushNow();
				this.connection.pause();
			}
		});
		this.registerDomEvent(window, "online", () => void this.onResume());
		this.registerDomEvent(window, "offline", () => this.connection.markOffline());
		this.registerDomEvent(window, "focus", () => void this.onResume());
	}

	private resumeAt = 0;

	private async onResume(): Promise<void> {
		if (this.unloaded) return;
		const now = Date.now();
		if (now - this.resumeAt < 2000) return;
		this.resumeAt = now;
		if (!this.isConfigured()) return;
		await this.connection.resume();
		if (this.unloaded) return;
		if (this.connection.ready && this.servicesRunning) {
			this.live.resync();
			await this.sync.resume();
		}
	}

	private registerVaultEvents(): void {
		const { vault } = this.app;
		this.registerEvent(
			vault.on("create", (file: TAbstractFile) => {
				if (file instanceof TFile) this.sync.onLocalCreateOrModify(file.path);
			}),
		);
		this.registerEvent(
			vault.on("modify", (file: TAbstractFile) => {
				if (file instanceof TFile) this.sync.onLocalCreateOrModify(file.path);
			}),
		);
		this.registerEvent(
			vault.on("delete", (file: TAbstractFile) => {
				this.sync.onLocalDelete(file.path, file instanceof TFolder);
			}),
		);
		this.registerEvent(
			vault.on("rename", (file: TAbstractFile, oldPath: string) => {
				if (file instanceof TFile || file instanceof TFolder) this.sync.onLocalRename(file, oldPath);
			}),
		);
	}

	private queueStatus(): void {
		if (this.unloaded || this.statusTimer !== null) return;
		this.statusTimer = window.setTimeout(() => {
			this.statusTimer = null;
			if (!this.unloaded) this.renderStatus();
		}, 150);
	}

	private statusInfo(): StatusInfo {
		const state = this.connection?.state ?? "signed-out";
		const active = this.app.workspace.getActiveFile();
		const peers = this.live?.peersFor(active?.path ?? null).map((p) => p.name) ?? [];
		let kind: StatusInfo["kind"];
		const pausedBy = this.sync?.pausedBy ?? null;
		if (state === "online") kind = pausedBy ? "paused" : this.sync.busy ? "syncing" : "synced";
		else if (state === "connecting") kind = "connecting";
		else if (state === "offline") kind = "offline";
		else if (state === "error") kind = "error";
		else kind = "signed-out";
		return {
			kind,
			pending: this.sync?.pendingCount ?? 0,
			peers,
			lastSync: this.settings.lastSyncTime,
			realtime: this.sync?.realtimeUp ?? false,
			error: this.connection?.lastError ?? "",
			pausedBy: pausedBy ? `${pausedBy.name} (${pausedBy.version})` : "",
			vault: this.settings.vaultId,
		};
	}

	private renderStatus(): void {
		const info = this.statusInfo();
		this.statusBar?.render(info);
		// The side-bar icon follows the same colours as the status bar.
		this.ribbonEl?.setAttr("data-tandemsync-state", info.kind);
		this.ribbonEl?.toggleClass("tandemsync-spinning", info.kind === "syncing");
	}

	statusText(): string {
		const info = this.statusInfo();
		const parts: string[] = [];
		switch (info.kind) {
			case "synced":
				parts.push("Everything is synced.");
				break;
			case "syncing":
				parts.push("Syncing right now.");
				break;
			case "offline":
				parts.push("You're offline. Changes will upload when you're back online.");
				break;
			case "connecting":
				parts.push("Connecting.");
				break;
			case "error":
				parts.push(`Something went wrong. ${info.error}`);
				break;
			case "paused":
				parts.push(`Syncing is paused because ${info.pausedBy} is on a newer version. Update the plugin on this device to keep syncing.`);
				break;
			default:
				parts.push("Not connected.");
		}
		if (info.pending > 0) parts.push(`${info.pending} change${info.pending > 1 ? "s" : ""} waiting to upload.`);
		if (info.peers.length > 0) parts.push(`Editing this note with ${info.peers.join(", ")}.`);
		return parts.join(" ");
	}

	private openMenu(evt: MouseEvent): void {
		const menu = new Menu();
		const ready = this.connection.ready;
		menu.addItem((i) => i.setTitle(this.statusText()).setIcon("info").setDisabled(true));
		menu.addSeparator();
		if (ready) {
			menu.addItem((i) => i.setTitle("Sync now").setIcon("refresh-cw").onClick(() => void this.sync.fullSync()));
			menu.addItem((i) =>
				i.setTitle("Check for changes").setIcon("download").onClick(() => void this.sync.fetchChanges({ silent: false })),
			);
			const file = this.app.workspace.getActiveFile();
			if (file && !isBinary(file.path)) {
				menu.addItem((i) => i.setTitle("Version history").setIcon("history").onClick(() => this.openHistory(file)));
			}
			menu.addItem((i) => i.setTitle("Restore a deleted note").setIcon("archive-restore").onClick(() => void this.openDeleted()));
		}
		menu.addItem((i) =>
			i
				.setTitle(ready ? "Reconnect" : "Connect")
				.setIcon("plug")
				.onClick(() => void this.connect()),
		);
		menu.showAtMouseEvent(evt);
	}

	private registerCommands(): void {
		this.addCommand({
			id: "show-sync-status",
			name: "Show sync status",
			callback: () => new Notice(`TandemSync: ${this.statusText()}`),
		});
		this.addCommand({
			id: "force-sync",
			name: "Sync now",
			callback: () => void this.sync.fullSync(),
		});
		this.addCommand({
			id: "fetch-now",
			name: "Check for changes",
			callback: () => void this.sync.fetchChanges({ silent: false }),
		});
		this.addCommand({
			id: "file-history",
			name: "Show version history of this note",
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				if (!file || isBinary(file.path) || !this.connection.ready) return false;
				if (!checking) this.openHistory(file);
				return true;
			},
		});
		this.addCommand({
			id: "restore-deleted",
			name: "Restore a deleted note",
			checkCallback: (checking) => {
				if (!this.connection.ready) return false;
				if (!checking) void this.openDeleted();
				return true;
			},
		});
		this.addCommand({
			id: "reconnect",
			name: "Reconnect",
			callback: () => void this.connect(),
		});
		this.registerObsidianProtocolHandler("tandemsync", (params) => {
			const code = parseConnectionCode(`obsidian://tandemsync?${new URLSearchParams(params as Record<string, string>).toString()}`);
			void this.applyConnectionCode(code ?? "");
		});
	}

	private registerFileMenu(): void {
		this.registerEvent(
			this.app.workspace.on("file-menu", (menu, file) => {
				if (!(file instanceof TFile) || isBinary(file.path) || !this.connection.ready) return;
				menu.addItem((i) =>
					i
						.setTitle("Version history")
						.setIcon("history")
						.setSection("info")
						.onClick(() => this.openHistory(file)),
				);
			}),
		);
	}

	openHistory(file: TFile): void {
		new HistoryModal(this.app, this.sync, file).open();
	}

	async openDeleted(): Promise<void> {
		try {
			const rows = await this.sync.listDeleted();
			new DeletedFilesModal(this.app, this.sync, rows).open();
		} catch (err) {
			new Notice(`TandemSync: could not load deleted notes. ${errorMessage(err)}`);
		}
	}
}
