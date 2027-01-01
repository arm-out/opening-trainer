import { FULL_ENGINE_PARTS } from '#lib/engine.ts';
import { FULL_SIZE, VERSION } from '#lib/stockfish.ts';

const CACHE_PREFIX = 'stockfish-';
const CACHE = CACHE_PREFIX + VERSION;

/** Downloads the full engine once and keeps it in the browser. */
class FullEngine {
	/** The URL of the joined file, once it's there. */
	url = $state<string>();
	#downloaded = $state(0);
	#request = $state.raw<AbortController>();
	#error = $state('');

	get downloading() {
		return this.#request !== undefined;
	}

	/** From 0 to 1. */
	get progress() {
		return this.#downloaded / FULL_SIZE;
	}

	get error() {
		return this.#error;
	}

	/** Uses the engine if it was downloaded before. */
	async restore() {
		if (this.url) return;
		try {
			if (!(await caches.has(CACHE))) return;
			const cache = await caches.open(CACHE);
			const parts = await Promise.all(FULL_ENGINE_PARTS.map((part) => cache.match(part)));
			if (parts.every((part) => part !== undefined)) {
				this.#join(await Promise.all(parts.map((part) => part.blob())));
			}
		} catch {
			// Storage is blocked. It can still be downloaded for this visit.
		}
	}

	async download() {
		if (this.downloading || this.url) return;
		const request = new AbortController();
		this.#request = request;
		this.#error = '';
		this.#downloaded = 0;
		try {
			const cache = await openCache();
			const parts: Blob[] = [];
			// Parts from a download that was cut short don't have to be fetched again.
			for (const url of FULL_ENGINE_PARTS) {
				const saved = await cache?.match(url);
				const part = saved ? await saved.blob() : await this.#fetch(url, request.signal);
				if (saved) this.#downloaded += part.size;
				else await cache?.put(url, new Response(part)).catch(() => {});
				request.signal.throwIfAborted();
				parts.push(part);
			}
			if (!this.#join(parts)) {
				await caches.delete(CACHE);
				this.#error = 'The download was damaged. Try again.';
			}
		} catch {
			if (!request.signal.aborted) {
				this.#error = "Couldn't download the engine. Check your connection and try again.";
			}
		} finally {
			this.#request = undefined;
		}
	}

	cancel() {
		this.#request?.abort();
	}

	#join(parts: Blob[]) {
		const file = new Blob(parts, { type: 'application/wasm' });
		if (file.size !== FULL_SIZE) return false;
		this.url = URL.createObjectURL(file);
		return true;
	}

	async #fetch(url: string, signal: AbortSignal) {
		const response = await fetch(url, { signal });
		if (!response.ok || !response.body) throw new Error(`${url}: ${response.status}`);
		const chunks: Uint8Array<ArrayBuffer>[] = [];
		const reader = response.body.getReader();
		for (;;) {
			const { done, value } = await reader.read();
			if (done) return new Blob(chunks);
			chunks.push(value);
			this.#downloaded += value.length;
		}
	}
}

/** Opens the cache for this version and drops the ones for older versions. */
async function openCache(): Promise<Cache | undefined> {
	try {
		for (const name of await caches.keys()) {
			if (name.startsWith(CACHE_PREFIX) && name !== CACHE) await caches.delete(name);
		}
		return await caches.open(CACHE);
	} catch {
		return undefined;
	}
}

export const fullEngineFile = new FullEngine();
