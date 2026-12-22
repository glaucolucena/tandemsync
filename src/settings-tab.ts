import { App, PluginSettingTab, Setting, SettingDefinitionItem } from "obsidian";
import type TandemSyncPlugin from "./main";
import { WELL_KNOWN_PLATFORM_PATHS, parseList } from "./settings";
import { timeAgo } from "./utils";

const PLATFORM_PREFIX = "platform:";

export class TandemSyncSettingTab extends PluginSettingTab {

	constructor(
		app: App,
		private plugin: TandemSyncPlugin,
	) {
		super(app, plugin);
		this.icon = "cloud";
	}

	refresh(): void {
		try {
			this.refreshDomState();
		} catch {
			// tab isn't open
		}
	}

	dispose(): void {
		// nothing to release
	}

	getControlValue(key: string): unknown {
		const s = this.plugin.settings;
		if (key === "excludedFolders") return s.excludedFolders.join("\n");
		if (key === "customPlatformPaths") {
			return s.platformExcludedPaths
				.filter((p) => !WELL_KNOWN_PLATFORM_PATHS.some((w) => w.path === p))
				.join("\n");
		}
		if (key.startsWith(PLATFORM_PREFIX)) {
			return s.platformExcludedPaths.includes(key.slice(PLATFORM_PREFIX.length));
		}
		return (s as unknown as Record<string, unknown>)[key];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		const s = this.plugin.settings;
		if (key === "excludedFolders") {
			s.excludedFolders = parseList(String(value));
		} else if (key === "customPlatformPaths") {
			const known = s.platformExcludedPaths.filter((p) => WELL_KNOWN_PLATFORM_PATHS.some((w) => w.path === p));
			s.platformExcludedPaths = [...known, ...parseList(String(value))];
		} else if (key.startsWith(PLATFORM_PREFIX)) {
			const path = key.slice(PLATFORM_PREFIX.length);
			const rest = s.platformExcludedPaths.filter((p) => p !== path);
			s.platformExcludedPaths = value === true ? [...rest, path] : rest;
		} else {
			const record = s as unknown as Record<string, unknown>;
			const trim = key === "serverUrl";
			record[key] = trim && typeof value === "string" ? value.trim() : value;
		}
		await this.plugin.saveSettings();
		await this.plugin.onSettingChanged(key);
		this.refresh();
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		const plugin = this.plugin;
		const s = plugin.settings;

		return [
			{
				type: "group",
				heading: "Connection",
				items: [
					{
						name: "Status",
						searchable: false,
						render: (setting) => this.renderStatus(setting),
					},
					{
						name: "Connection code",
						desc: "Paste the link or code you got from whoever runs your server. It sets the server and your access in one step.",
						aliases: ["token", "server", "link", "invite"],
						render: (setting) => {
							const plugin = this.plugin;
							let value = "";
							setting.addText((text) => {
								text.inputEl.type = "password";
								text.inputEl.autocomplete = "off";
								text.setPlaceholder(plugin.settings.serverUrl ? "Connected code saved (paste a new one to replace)" : "Paste the code here");
								text.onChange((v) => (value = v));
								text.inputEl.addEventListener("keydown", (ev) => {
									if (ev.key === "Enter") void go(text);
								});
							});
							const go = async (text?: { setValue(v: string): unknown }) => {
								if (!value.trim()) return;
								const ok = await plugin.applyConnectionCode(value);
								if (ok) {
									value = "";
									text?.setValue("");
								}
							};
							setting.addButton((btn) =>
								btn
									.setButtonText("Connect")
									.setCta()
									.onClick(async () => {
										btn.setButtonText("Connecting…").setDisabled(true);
										try {
											if (value.trim()) await go();
											else await plugin.connect();
										} finally {
											btn.setButtonText("Connect").setDisabled(false);
										}
									}),
							);
						},
					},
					{
						name: "Disconnect",
						desc: "Stop syncing on this device. Your notes stay where they are.",
						action: () => void plugin.signOut(),
					},
					{
						name: "Forget this connection",
						desc: "Remove the saved server and token from this device.",
						aliases: ["credentials", "secret", "remove token"],
						action: () => void plugin.forgetSecrets(),
					},
				],
			},
			{
				type: "group",
				heading: "This device",
				items: [
					{
						name: "Device name",
						desc: "Shown to your other devices when you edit the same note, and in version history.",
						control: { type: "text", key: "deviceName", placeholder: "My laptop" },
					},
				],
			},
			{
				type: "group",
				heading: "Syncing",
				items: [
					{
						name: "Sync when Obsidian opens",
						desc: "Do a full check of every file at startup. Changes made while Obsidian is open are always synced right away.",
						control: { type: "toggle", key: "syncOnStartup" },
					},
					{
						name: "Full check every",
						desc: "A background safety net that compares everything. Set to 0 to turn it off.",
						control: {
							type: "slider",
							key: "syncIntervalMinutes",
							min: 0,
							max: 60,
							step: 1,
							displayFormat: (v) => (v === 0 ? "Off" : `${v} min`),
						},
					},
					{
						name: "When a note changed on two devices",
						desc: "Keeping both is the safest. The other version is saved next to the note so nothing gets lost.",
						aliases: ["conflict"],
						control: {
							type: "dropdown",
							key: "conflictMode",
							options: { "keep-both": "Keep both versions", newest: "Keep the newest one" },
						},
					},
					{
						name: "Largest file to sync (MB)",
						desc: "Bigger files are skipped. Set to 0 for no limit.",
						control: { type: "number", key: "maxFileSizeMB", min: 0, placeholder: "50" },
					},
					{
						name: "Folders to skip",
						desc: "One folder per line, for example Templates or Archive/old.",
						aliases: ["exclude", "ignore"],
						control: { type: "textarea", key: "excludedFolders", placeholder: "Templates\nArchive/old", rows: 3 },
					},
				],
			},
			{
				type: "group",
				heading: "Live editing",
				items: [
					{
						name: "Live editing",
						desc: "When the same note is open on two devices, typing shows up on the other one right away, like Google Docs.",
						aliases: ["collaboration", "realtime", "crdt"],
						control: { type: "toggle", key: "liveEditing" },
					},
					{
						name: "Show other cursors",
						desc: "See where your other devices are typing.",
						visible: () => s.liveEditing,
						control: { type: "toggle", key: "showCursors" },
					},
					{
						name: "Show who is here",
						desc: "Small badges in the corner of a note for each device that has it open.",
						visible: () => s.liveEditing,
						control: { type: "toggle", key: "showPresence" },
					},
				],
			},
			{
				type: "group",
				heading: "Obsidian settings folder",
				items: [
					{
						name: "Sync settings, themes and plugins",
						desc: "Keeps your Obsidian setup the same on every device, including which plugins are turned on. Off by default because plugin data changes often and every device gets the same plugins.",
						aliases: ["config", "obsidian folder"],
						control: { type: "toggle", key: "syncConfigFolder" },
					},
					{
						name: "Sync open tabs and layout",
						desc: "Usually best left off, otherwise your tabs jump around when you switch devices.",
						aliases: ["workspace"],
						visible: () => s.syncConfigFolder,
						control: { type: "toggle", key: "syncWorkspace" },
					},
					{
						type: "page",
						name: "Keep separate for phone and computer",
						desc: "Pick settings that should stay different on mobile and desktop.",
						displayValue: () => {
							const n = s.platformExcludedPaths.length;
							return n === 0 ? "None" : `${n} selected`;
						},
						items: [
							{
								type: "group",
								heading: "Separate on phone and computer",
								items: [
									...WELL_KNOWN_PLATFORM_PATHS.map((w) => ({
										name: w.label,
										desc: w.desc,
										control: { type: "toggle" as const, key: `${PLATFORM_PREFIX}${w.path}` },
									})),
									{
										name: "Other paths",
										desc: "One per line, relative to the settings folder, for example plugins/dataview/.",
										control: { type: "textarea", key: "customPlatformPaths", rows: 3 },
									},
								],
							},
						],
					},
				],
			},
			{
				type: "group",
				heading: "Tools",
				items: [
					{
						name: "Show sync button in the ribbon",
						desc: "Handy on mobile where there is no status bar.",
						control: { type: "toggle", key: "showRibbonIcon" },
					},
					{
						name: "Sync now",
						desc: "Compare every file with the cloud and fix anything that is out of date.",
						disabled: () => !plugin.connection.ready,
						action: () => void plugin.sync.fullSync(),
					},
					{
						name: "Restore a deleted note",
						desc: "Bring back notes that were deleted on any of your devices.",
						disabled: () => !plugin.connection.ready,
						action: () => void plugin.openDeleted(),
					},
					{
						type: "page",
						name: "Reset and clean up",
						desc: "Start fresh if something got into a bad state.",
						aliases: ["reset", "wipe", "clear", "tombstones"],
						items: [
							{
								type: "group",
								heading: "This device",
								items: [
									{
										name: "Forget this device's sync index",
										desc: "Compare every file with the server again as if this device was new. Nothing is deleted.",
										action: () => void plugin.forgetLocalState(),
									},
								],
							},
							{
								type: "group",
								heading: "Server",
								items: [
									{
										name: "Clear deleted files",
										desc: "Remove the records of deleted files for this vault from the server. You can't restore those notes afterwards.",
										disabled: () => !plugin.connection.ready,
										action: () => void plugin.clearDeletedOnServer(),
									},
									{
										name: "Start over from this device",
										desc: "Delete everything stored on the server for this vault, then upload this device's files again. Turn off the plugin on your other devices first.",
										disabled: () => !plugin.connection.ready || !s.vaultId,
										action: () => void plugin.startOver(),
									},
								],
							},
						],
					},
				],
			},
		];
	}

	private renderStatus(setting: Setting): () => void {
		const update = () => {
			const conn = this.plugin.connection;
			let text: string;
			switch (conn.state) {
				case "online":
					{
						const vault = this.plugin.settings.vaultId || conn.userId || "?";
						const who = (conn.accessName ? ` as "${conn.accessName}"` : "") + (conn.readOnly ? " (read only)" : "");
						text = `Connected to ${new URL(this.plugin.settings.serverUrl).host}. Vault: ${vault}${who}.`;
					}
					break;
				case "connecting":
					text = "Connecting…";
					break;
				case "offline":
					text = "Offline. It will reconnect by itself when the network is back.";
					break;
				case "error":
					text = `Not connected. ${conn.lastError}`;
					break;
				default:
					text = "Not connected yet.";
			}
			const last = this.plugin.settings.lastSyncTime;
			if (last > 0) text += ` Last full sync ${timeAgo(last)}.`;
			setting.setDesc(text);
		};
		update();
		return this.plugin.connection.onChange(update);
	}

}
