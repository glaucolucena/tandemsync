// Cliente do servidor TandemSync: consultas, anexos e canais em tempo real (HTTP + WebSocket), na forma que o resto do plugin espera.
// (from/select/upsert..., storage, channel), para o resto do código continuar igual.
export interface RemoteError {
	message: string;
	code?: string;
	status?: number;
	name?: string;
}
type Result<T> = { data: T; error: null } | { data: null; error: RemoteError };

export const REALTIME_SUBSCRIBE_STATES = {
	SUBSCRIBED: "SUBSCRIBED",
	TIMED_OUT: "TIMED_OUT",
	CLOSED: "CLOSED",
	CHANNEL_ERROR: "CHANNEL_ERROR",
} as const;

interface Filter {
	c: string;
	o: "eq" | "in" | "gte" | "notnull";
	v?: unknown;
}

function failure(err: unknown): { data: null; error: RemoteError } {
	const message = err instanceof Error ? err.message : String(err);
	return { data: null, error: { message, name: err instanceof Error ? err.name : "Error", status: 0 } };
}

export class RemoteClient {
	readonly storage: { from(bucket: string): RemoteBucket };
	private channels = new Set<RemoteChannel>();
	private closed = false;

	constructor(readonly baseUrl: string, readonly token: string) {
		this.baseUrl = baseUrl.replace(/\/+$/, "");
		this.storage = { from: (bucket) => new RemoteBucket(this, bucket) };
	}

	headers(extra?: Record<string, string>): Record<string, string> {
		return { authorization: `Bearer ${this.token}`, ...extra };
	}

	async whoami(): Promise<{ tenant: string; name: string; readOnly?: boolean }> {
		const res = await fetch(`${this.baseUrl}/v1/whoami`, { headers: this.headers() });
		if (res.status === 401) throw Object.assign(new Error("invalid token"), { status: 401, code: "unauthorized" });
		if (!res.ok) throw new Error(`server answered ${res.status}`);
		return (await res.json()) as { tenant: string; name: string; readOnly?: boolean };
	}

	from(table: string): RemoteQuery {
		return new RemoteQuery(this, table);
	}

	async query(body: Record<string, unknown>): Promise<Result<unknown[]>> {
		try {
			const res = await fetch(`${this.baseUrl}/v1/q`, { method: "POST", headers: this.headers(), body: JSON.stringify(body) });
			if (res.status === 401) return { data: null, error: { message: "invalid token", code: "unauthorized", status: 401 } };
			if (!res.ok) return { data: null, error: { message: `server answered ${res.status}`, status: res.status } };
			return (await res.json()) as Result<unknown[]>;
		} catch (err) {
			return failure(err);
		}
	}

	channel(name: string, opts?: { config?: { private?: boolean; broadcast?: { self?: boolean; ack?: boolean }; presence?: { key?: string; enabled?: boolean } } }): RemoteChannel {
		const ch = new RemoteChannel(this, name, opts?.config?.presence?.key);
		this.channels.add(ch);
		return ch;
	}

	removeChannel(ch: RemoteChannel): Promise<void> {
		ch.close();
		this.channels.delete(ch);
		return Promise.resolve();
	}

	removeAllChannels(): Promise<void> {
		for (const ch of this.channels) ch.close();
		this.channels.clear();
		return Promise.resolve();
	}

	get isClosed(): boolean {
		return this.closed;
	}

	dispose(): void {
		this.closed = true;
		void this.removeAllChannels();
	}

	wsUrl(topic: string, peer: string): string {
		const u = new URL(`${this.baseUrl}/v1/ws`);
		u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
		u.searchParams.set("token", this.token);
		u.searchParams.set("topic", topic);
		u.searchParams.set("peer", peer);
		return u.toString();
	}
}

type ThenArgs<T> = { data: T; error: RemoteError | null };

export class RemoteQuery implements PromiseLike<ThenArgs<unknown>> {
	private op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
	private body: Record<string, unknown> = {};
	private filters: Filter[] = [];
	private orders: { c: string; asc: boolean }[] = [];
	private columns: string | null = null;
	private expect: "many" | "single" = "many";

	constructor(private client: RemoteClient, private table: string) {}

	select(cols?: string): this {
		this.columns = cols ?? null;
		return this;
	}
	insert(values: unknown): this {
		this.op = "insert";
		this.body.values = values;
		return this;
	}
	update(values: unknown): this {
		this.op = "update";
		this.body.values = values;
		return this;
	}
	upsert(values: unknown, opts?: { onConflict?: string; ignoreDuplicates?: boolean }): this {
		this.op = "upsert";
		this.body.values = values;
		if (opts?.ignoreDuplicates) this.body.ignoreDuplicates = true;
		return this;
	}
	delete(): this {
		this.op = "delete";
		return this;
	}
	eq(c: string, v: unknown): this {
		this.filters.push({ c, o: "eq", v });
		return this;
	}
	in(c: string, v: unknown[]): this {
		this.filters.push({ c, o: "in", v });
		return this;
	}
	gte(c: string, v: unknown): this {
		this.filters.push({ c, o: "gte", v });
		return this;
	}
	not(c: string, _op: string, _v: unknown): this {
		this.filters.push({ c, o: "notnull" });
		return this;
	}
	order(c: string, opts?: { ascending?: boolean }): this {
		this.orders.push({ c, asc: opts?.ascending !== false });
		return this;
	}
	limit(n: number): this {
		this.body.limit = n;
		return this;
	}
	range(from: number, to: number): this {
		this.body.range = [from, to];
		return this;
	}
	single<T = unknown>(): PromiseLike<ThenArgs<T>> {
		this.expect = "single";
		return this as unknown as PromiseLike<ThenArgs<T>>;
	}

	then<R1 = ThenArgs<unknown>, R2 = never>(
		onfulfilled?: ((value: ThenArgs<unknown>) => R1 | PromiseLike<R1>) | null,
		onrejected?: ((reason: unknown) => R2 | PromiseLike<R2>) | null,
	): Promise<R1 | R2> {
		return this.run().then(onfulfilled, onrejected);
	}

	private async run(): Promise<ThenArgs<unknown>> {
		const res = await this.client.query({
			table: this.table,
			op: this.op,
			columns: this.columns,
			filters: this.filters,
			order: this.orders,
			...this.body,
		});
		if (res.error) return { data: null, error: res.error };
		if (this.expect === "single") {
			if (res.data.length !== 1) {
				return { data: null, error: { message: "JSON object requested, multiple (or no) rows returned", code: "PGRST116" } };
			}
			return { data: res.data[0], error: null };
		}
		return { data: res.data, error: null };
	}
}

export class RemoteBucket {
	constructor(private client: RemoteClient, private bucket: string) {}

	private url(key: string): string {
		const all = [this.bucket, ...key.split("/")].map(encodeURIComponent).join("/");
		return `${this.client.baseUrl}/v1/blobs/${all}`;
	}

	async upload(key: string, data: ArrayBuffer | Blob | Uint8Array, _opts?: unknown): Promise<Result<{ path: string }>> {
		try {
			const body = data instanceof ArrayBuffer ? new Uint8Array(data) : data;
			const res = await fetch(this.url(key), { method: "PUT", headers: this.client.headers(), body });
			if (!res.ok) return { data: null, error: { message: `upload answered ${res.status}`, status: res.status } };
			return { data: { path: key }, error: null };
		} catch (err) {
			return failure(err);
		}
	}

	async download(key: string): Promise<Result<Blob>> {
		try {
			const res = await fetch(this.url(key), { headers: this.client.headers() });
			if (!res.ok) return { data: null, error: { message: `download answered ${res.status}`, status: res.status } };
			return { data: await res.blob(), error: null };
		} catch (err) {
			return failure(err);
		}
	}

	async remove(keys: string[]): Promise<Result<unknown>> {
		try {
			const res = await fetch(`${this.client.baseUrl}/v1/blobs/remove`, {
				method: "POST",
				headers: this.client.headers(),
				body: JSON.stringify({ keys: keys.map((k) => `${this.bucket}/${k}`) }),
			});
			if (!res.ok) return { data: null, error: { message: `remove answered ${res.status}`, status: res.status } };
			return { data: {}, error: null };
		} catch (err) {
			return failure(err);
		}
	}

	async move(from: string, to: string): Promise<Result<unknown>> {
		try {
			const res = await fetch(`${this.client.baseUrl}/v1/blobs/move`, {
				method: "POST",
				headers: this.client.headers(),
				body: JSON.stringify({ from: `${this.bucket}/${from}`, to: `${this.bucket}/${to}` }),
			});
			if (!res.ok) return { data: null, error: { message: `move answered ${res.status}`, status: res.status } };
			return { data: {}, error: null };
		} catch (err) {
			return failure(err);
		}
	}

	async list(dir: string, _opts?: { limit?: number }): Promise<Result<{ name: string }[]>> {
		try {
			const res = await fetch(`${this.url(dir)}?list`, { headers: this.client.headers() });
			if (!res.ok) return { data: null, error: { message: `list answered ${res.status}`, status: res.status } };
			const { names } = (await res.json()) as { names: string[] };
			return { data: names.map((name) => ({ name })), error: null };
		} catch (err) {
			return failure(err);
		}
	}
}

/** Mensagem vinda do servidor pelo WebSocket; os campos dependem do tipo `t`. */
type ServerMessage = { t?: string; eventType?: string; new?: unknown; old?: unknown; peers?: Record<string, unknown>; [k: string]: unknown };
type Listener = { type: string; event?: string; filter?: Record<string, unknown>; cb: (payload: any) => void };
const RECONNECT_MS = [1000, 3000, 8000, 20000, 45000];

export class RemoteChannel {
	state: "closed" | "joining" | "joined" | "errored" = "closed";
	private ws: WebSocket | null = null;
	private listeners: Listener[] = [];
	private statusCb: ((status: string, err?: { message: string }) => void) | null = null;
	private presence: Record<string, unknown[]> = {};
	private tracked: unknown = null;
	private removed = false;
	private attempt = 0;
	private timer: number | null = null;
	private ping: number | null = null;
	private peer: string;

	constructor(private client: RemoteClient, private name: string, key?: string) {
		this.peer = key ?? Math.random().toString(36).slice(2);
	}

	on<T = never>(
		type: string,
		filter: Record<string, unknown>,
		cb: (payload: [T] extends [never] ? any : { eventType: string; new: T; old: Partial<T> }) => void,
	): this {
		this.listeners.push({ type, event: filter.event as string | undefined, filter, cb: cb as (payload: any) => void });
		return this;
	}

	subscribe(cb?: (status: string, err?: { message: string }) => void): this {
		this.statusCb = cb ?? null;
		this.open();
		return this;
	}

	private get topic(): string {
		return this.listeners.some((l) => l.type === "postgres_changes") ? "vault" : this.name;
	}

	private open(): void {
		if (this.removed) return;
		this.state = "joining";
		let ws: WebSocket;
		try {
			ws = new WebSocket(this.client.wsUrl(this.topic, this.peer));
		} catch (err) {
			this.drop(err instanceof Error ? err.message : String(err));
			return;
		}
		this.ws = ws;
		ws.onmessage = (ev) => {
			if (this.ws !== ws) return;
			let m: ServerMessage;
			try {
				m = JSON.parse(String(ev.data)) as ServerMessage;
			} catch {
				return;
			}
			this.handle(m);
		};
		ws.onclose = () => {
			if (this.ws === ws) this.drop("connection closed");
		};
		ws.onerror = () => {
			/* onclose follows */
		};
	}

	private handle(m: ServerMessage): void {
		if (m.t === "ready") {
			this.attempt = 0;
			this.state = "joined";
			this.ping = window.setInterval(() => this.rawSend({ t: "ping" }), 25000);
			if (this.tracked) this.rawSend({ t: "track", meta: this.tracked });
			this.statusCb?.(REALTIME_SUBSCRIBE_STATES.SUBSCRIBED);
		} else if (m.t === "bc") {
			for (const l of this.listeners) if (l.type === "broadcast") l.cb({ payload: m.payload });
		} else if (m.t === "presence") {
			this.presence = {};
			for (const [k, meta] of Object.entries(m.peers ?? {})) this.presence[k] = [meta];
			for (const l of this.listeners) if (l.type === "presence") l.cb({});
		} else if (m.t === "change") {
			for (const l of this.listeners) {
				if (l.type !== "postgres_changes") continue;
				const vaultId = /vault_id=eq\.(.+)$/.exec(String(typeof l.filter?.filter === "string" ? l.filter.filter : ""))?.[1];
				const row = (m.new ?? m.old) as { vault_id?: string } | undefined;
				if (vaultId && m.eventType !== "DELETE" && row?.vault_id !== vaultId) continue;
				l.cb({ eventType: m.eventType, new: m.new, old: m.old });
			}
		}
	}

	private drop(reason: string): void {
		if (this.ping !== null) window.clearInterval(this.ping);
		this.ping = null;
		this.ws = null;
		this.presence = {};
		if (this.removed) return;
		const wasJoined = this.state === "joined";
		this.state = "errored";
		this.statusCb?.(wasJoined ? REALTIME_SUBSCRIBE_STATES.CLOSED : REALTIME_SUBSCRIBE_STATES.CHANNEL_ERROR, { message: reason });
		const delay = RECONNECT_MS[Math.min(this.attempt++, RECONNECT_MS.length - 1)] ?? 45000;
		this.timer = window.setTimeout(() => {
			this.timer = null;
			this.open();
		}, delay);
	}

	private rawSend(m: unknown): void {
		if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
	}

	send(msg: { type: string; event: string; payload: unknown }): Promise<string> {
		this.rawSend({ t: "bc", payload: msg.payload });
		return Promise.resolve("ok");
	}

	track(meta: unknown): Promise<string> {
		this.tracked = meta;
		this.rawSend({ t: "track", meta });
		return Promise.resolve("ok");
	}

	untrack(): Promise<string> {
		this.tracked = null;
		this.rawSend({ t: "untrack" });
		return Promise.resolve("ok");
	}

	presenceState<T>(): Record<string, T[]> {
		return this.presence as Record<string, T[]>;
	}

	close(): void {
		this.removed = true;
		this.state = "closed";
		if (this.timer !== null) window.clearTimeout(this.timer);
		if (this.ping !== null) window.clearInterval(this.ping);
		const ws = this.ws;
		this.ws = null;
		try {
			ws?.close();
		} catch {
			/* already closed */
		}
	}
}

export type RealtimeChannel = RemoteChannel;
