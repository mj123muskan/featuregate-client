# featuregate-client

Typed client for [FeatureGate](https://github.com/mj123muskan/FeatureGate) — read your feature flags & remote config from any Node/JS app in a couple of lines. Zero runtime dependencies; works in Node 18+, Bun, Deno, and the browser.

```bash
npm install featuregate-client
```

## Usage

```ts
import { FeatureGate } from 'featuregate-client';

const fg = new FeatureGate({
  url: 'https://feature-gate.vercel.app', // your deployed service
  apiKey: process.env.FG_KEY!             // a project read key (fg_...)
});

// on/off gate
if (await fg.isEnabled('booking.byHour')) {
  // show hourly booking
}

// typed remote config
const clock = await fg.getString('clock.style', 'digital'); // 'analog' | 'digital'
const maxItems = await fg.getNumber('cart.maxItems', 10);
const tiers = await fg.getJson('pricing.tiers', { free: 0 });
```

Every flag has two parts: **`enabled`** (the on/off switch) and a typed **`value`**.
A typical gate checks `isEnabled`; remote-config reads use the typed getters.

## Caching

Flags are cached in memory for **15s** by default (one network call per window,
concurrent reads are coalesced). Tune or disable it:

```ts
const fg = new FeatureGate({ url, apiKey, cacheTtlMs: 30_000 }); // 30s
const fg2 = new FeatureGate({ url, apiKey, cacheTtlMs: 0 });     // always fetch
await fg.getAll({ fresh: true }); // bypass cache for one read
fg.clearCache();                  // force a refresh next read
```

If a refresh fails but a previous value is cached, the client serves the **stale**
value rather than throwing (so a flag-service blip won't break your app).

## API

| Method | Returns |
| --- | --- |
| `isEnabled(key, fallback = false)` | `Promise<boolean>` — the on/off switch |
| `getValue<T>(key, fallback?)` | `Promise<T \| undefined>` — raw value |
| `getBoolean(key, fallback = false)` | `Promise<boolean>` |
| `getString(key, fallback = '')` | `Promise<string>` |
| `getNumber(key, fallback = 0)` | `Promise<number>` |
| `getJson<T>(key, fallback)` | `Promise<T>` |
| `getAll({ fresh? })` | `Promise<Flags>` — the whole map |
| `clearCache()` | `void` |

### Options

```ts
new FeatureGate({
  url: string,           // required — service base URL
  apiKey: string,        // required — project read key
  cacheTtlMs?: number,   // default 15000
  timeoutMs?: number,    // default 5000
  fetch?: typeof fetch   // custom fetch for runtimes without a global
});
```

## No SDK? It's just one HTTP call

```bash
curl -H "x-api-key: fg_xxx" https://feature-gate.vercel.app/api/v1/flags
```

This package is a thin, typed wrapper around that endpoint — use it from any
language with a plain GET request.

## License

MIT
