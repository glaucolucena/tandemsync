import { RemoteClient } from "./remote";
import { Notice } from "obsidian";
import { errorMessage } from "./utils";

export type ConnectionState =
	| "signed-out"
	| "connecting"
	| "online"
	| "offline"
	| "error";

export interface ConnectionHost {
	settings: { serverUrl: string };
	getToken(): string;
	/** Asked before going online. False keeps everything stopped. */
	allowVault(client: RemoteClient, vaultId: string): Promise<boolean>;
}

const RETRY_STEPS_MS = [3000, 10000, 30000, 60000, 120000];

export function isNetworkError(err: unknown): boolean {
	if (!navigator.onLine) return true;
	const msg = errorMessage(err);
	return /failed to fetch|load failed|network|timed? ?out|offline|fetch error|socket|ECONN|ENOTFOUND/i.test(msg);
}

export class Connection {
	client: RemoteClient | null = null;
	userId: string | null = null;
	/** Name the server gave this access (the person or device), shown in settings. */
	accessName = "";
	/** This access only receives changes: the server refuses what it sends. */
	readOnly = false;
	state: ConnectionState = "signed-out";
	lastError = "";

	private listeners = new Set<(state: ConnectionState) => void>();
	private retryTimer: number | null = null;
	private retryStep = 0;
	private connecting: Promise<boolean> | null = null;
	private _disposed = false;
	// Connection the user turned down; only asked again when they connect by hand.
	private refused = "";

	constructor(private host: ConnectionHost) {}

	get disposed(): boolean {
		return this._disposed;
	}

	get ready(): boolean {
		return !this._disposed && this.client !== null && this.userId !== null && this.state === "online";
	}

	onChange(cb: (state: ConnectionState) => void): () => void {
		if (this._disposed) return () => {};
		this.listeners.add(cb);
		return () => this.listeners.delete(cb);
	}

	private setState(state: ConnectionState, error = ""): void {
		if (this._disposed) return;
		this.lastError = error;
		if (this.state === state) return;
		this.state = state;
		for (const cb of this.listeners) cb(state);
	}

	connect(interactive = false): Promise<boolean> {
		if (this._disposed) return Promise.resolve(false);
		if (this.connecting) return this.connecting;
		const p = this.doConnect(interactive).finally(() => {
			if (this.connecting === p) this.connecting = null;
		});
		this.connecting = p;
		return p;
	}

	private async doConnect(interactive: boolean): Promise<boolean> {
		if (this._disposed) return false;
		this.clearRetry();
		const { serverUrl } = this.host.settings;
		const token = this.host.getToken();

		if (!serverUrl || !token) {
			this.setState("signed-out");
			if (interactive) new Notice("Sync: fill in the server address and the token first.");
			return false;
		}

		try {
			new URL(serverUrl);
		} catch {
			this.setState("error", "Server address is not valid");
			if (interactive) new Notice("Sync: the server address doesn't look right.");
			return false;
		}

		const access = `${serverUrl}|${token}`;
		if (!interactive && this.refused === access) return false;
		this.refused = "";
		this.setState("connecting");

		if (!this.client || this.client.baseUrl !== serverUrl.replace(/\/+$/, "") || this.client.token !== token) {
			this.teardownClient();
			this.client = new RemoteClient(serverUrl, token);
		}

		const client = this.client;
		try {
			const who = await client.whoami();
			if (this._disposed || this.client !== client) {
				this.teardownClient();
				return false;
			}
			const allowed = await this.host.allowVault(client, who.tenant);
			if (this._disposed || this.client !== client) return false;
			if (!allowed) {
				this.refused = access;
				this.setState("error", "Not linked: this folder and that vault don't match");
				return false;
			}
			this.userId = who.tenant;
			this.accessName = who.name;
			this.readOnly = who.readOnly === true;
			this.retryStep = 0;
			this.setState("online");
			if (interactive) new Notice(this.readOnly ? "Sync: connected, read only. Your changes here are not sent." : "Sync: connected");
			return true;
		} catch (err) {
			if (this._disposed || this.client !== client) {
				this.teardownClient();
				return false;
			}
			if ((err as { status?: number }).status === 401) {
				this.setState("error", "The token was not accepted");
				if (interactive) new Notice("Sync: the server did not accept this token.", 8000);
			} else if (isNetworkError(err)) {
				this.setState("offline", "No connection");
				this.scheduleRetry();
			} else {
				this.setState("error", errorMessage(err));
				if (interactive) new Notice(`Sync: could not connect. ${errorMessage(err)}`, 8000);
			}
			console.error("Sync: connect failed", err);
			return false;
		}
	}

	async signOut(): Promise<void> {
		this.clearRetry();
		this.connecting = null;
		this.teardownClient();
		this.userId = null;
		this.accessName = "";
		this.setState("signed-out");
	}

	pause(): void {
		/* nothing to pause: there is no session to refresh */
	}

	async resume(): Promise<void> {
		const client = this.client;
		if (this._disposed || !client) return;
		if (this.state === "offline" || this.state === "error") {
			await this.connect();
			return;
		}
		if (this.state !== "online") return;
		try {
			// the permission may have been changed on the server since we connected
			this.readOnly = (await client.whoami()).readOnly === true;
		} catch (err) {
			if (this._disposed) return;
			if (isNetworkError(err)) this.markOffline();
			else await this.connect();
		}
	}

	markOffline(): void {
		if (this._disposed) return;
		if (this.state === "online") {
			this.setState("offline", "No connection");
			this.scheduleRetry();
		}
	}

	private scheduleRetry(): void {
		if (this._disposed || this.retryTimer !== null) return;
		const delay = RETRY_STEPS_MS[Math.min(this.retryStep, RETRY_STEPS_MS.length - 1)] ?? 60000;
		this.retryStep++;
		this.retryTimer = window.setTimeout(() => {
			this.retryTimer = null;
			if (!this._disposed) void this.connect();
		}, delay);
	}

	private clearRetry(): void {
		if (this.retryTimer !== null) {
			window.clearTimeout(this.retryTimer);
			this.retryTimer = null;
		}
	}

	private teardownClient(): void {
		this.client?.dispose();
		this.client = null;
	}

	dispose(): void {
		this._disposed = true;
		this.clearRetry();
		this.connecting = null;
		this.listeners.clear();
		const client = this.client;
		this.client = null;
		this.userId = null;
		this.accessName = "";
		this.state = "signed-out";
		this.client = client;
		this.teardownClient();
	}
}
