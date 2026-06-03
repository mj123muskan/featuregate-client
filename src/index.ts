/**
 * featuregate-client — a tiny typed client for the FeatureGate service.
 * Zero runtime dependencies; works in Node 18+, Bun, Deno, and the browser.
 */

export type FlagType = 'boolean' | 'string' | 'number' | 'json';

export interface ResolvedFlag {
	type: FlagType;
	value: unknown;
	/** The on/off switch for the flag. */
	enabled: boolean;
}

export type Flags = Record<string, ResolvedFlag>;

export interface FeatureGateOptions {
	/** Base URL of your FeatureGate service, e.g. `https://feature-gate.vercel.app`. */
	url: string;
	/** A project's read API key (starts with `fg_`). */
	apiKey: string;
	/** How long to cache flags in memory, in ms. Default 15000. Set 0 to always fetch. */
	cacheTtlMs?: number;
	/** Per-request timeout in ms. Default 5000. */
	timeoutMs?: number;
	/** Custom fetch implementation, for runtimes without a global `fetch`. */
	fetch?: typeof globalThis.fetch;
}

export class FeatureGateError extends Error {
	status?: number;
	constructor(message: string, status?: number) {
		super(message);
		this.name = 'FeatureGateError';
		this.status = status;
	}
}

export class FeatureGate {
	private readonly url: string;
	private readonly apiKey: string;
	private readonly ttl: number;
	private readonly timeoutMs: number;
	private readonly fetchFn: typeof globalThis.fetch;
	private cache: { flags: Flags; at: number } | null = null;
	private inflight: Promise<Flags> | null = null;

	constructor(opts: FeatureGateOptions) {
		if (!opts?.url) throw new FeatureGateError('FeatureGate: `url` is required');
		if (!opts?.apiKey) throw new FeatureGateError('FeatureGate: `apiKey` is required');
		this.url = opts.url.replace(/\/+$/, '');
		this.apiKey = opts.apiKey;
		this.ttl = opts.cacheTtlMs ?? 15_000;
		this.timeoutMs = opts.timeoutMs ?? 5_000;
		const f = opts.fetch ?? globalThis.fetch;
		if (typeof f !== 'function') {
			throw new FeatureGateError('FeatureGate: no global `fetch` found — pass `fetch` in options');
		}
		this.fetchFn = f;
	}

	/** Fetch all flags for the project (cached). Pass `{ fresh: true }` to bypass the cache. */
	async getAll({ fresh = false }: { fresh?: boolean } = {}): Promise<Flags> {
		if (!fresh && this.cache && Date.now() - this.cache.at < this.ttl) {
			return this.cache.flags;
		}
		// coalesce concurrent refreshes into a single request
		if (this.inflight) return this.inflight;
		this.inflight = this.load().finally(() => {
			this.inflight = null;
		});
		return this.inflight;
	}

	private async load(): Promise<Flags> {
		const ctrl = new AbortController();
		const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
		try {
			const res = await this.fetchFn(`${this.url}/api/v1/flags`, {
				headers: { 'x-api-key': this.apiKey },
				signal: ctrl.signal
			});
			if (!res.ok) {
				if (this.cache) return this.cache.flags; // serve stale on error
				throw new FeatureGateError(`FeatureGate: HTTP ${res.status}`, res.status);
			}
			const body = (await res.json()) as { flags?: Flags };
			const flags = body.flags ?? {};
			this.cache = { flags, at: Date.now() };
			return flags;
		} catch (err) {
			if (this.cache) return this.cache.flags; // resilience: stale-on-error
			if (err instanceof FeatureGateError) throw err;
			throw new FeatureGateError(`FeatureGate: request failed — ${(err as Error).message}`);
		} finally {
			clearTimeout(timer);
		}
	}

	/** Whether a flag's on/off switch is enabled. Returns `fallback` if the flag is missing. */
	async isEnabled(key: string, fallback = false): Promise<boolean> {
		const flag = (await this.getAll())[key];
		return flag ? flag.enabled : fallback;
	}

	/** A flag's raw value, or `fallback` if the flag is missing. */
	async getValue<T = unknown>(key: string, fallback?: T): Promise<T | undefined> {
		const flag = (await this.getAll())[key];
		return flag ? (flag.value as T) : fallback;
	}

	/** A boolean flag's value (not its enabled switch). */
	async getBoolean(key: string, fallback = false): Promise<boolean> {
		const flag = (await this.getAll())[key];
		return flag && typeof flag.value === 'boolean' ? flag.value : fallback;
	}

	/** A string flag's value. */
	async getString(key: string, fallback = ''): Promise<string> {
		const flag = (await this.getAll())[key];
		return flag && typeof flag.value === 'string' ? flag.value : fallback;
	}

	/** A number flag's value. */
	async getNumber(key: string, fallback = 0): Promise<number> {
		const flag = (await this.getAll())[key];
		return flag && typeof flag.value === 'number' ? flag.value : fallback;
	}

	/** A json flag's value, typed by the caller. */
	async getJson<T = unknown>(key: string, fallback: T): Promise<T> {
		const flag = (await this.getAll())[key];
		return flag ? (flag.value as T) : fallback;
	}

	/** Drop the in-memory cache so the next read hits the network. */
	clearCache(): void {
		this.cache = null;
	}
}

export default FeatureGate;
