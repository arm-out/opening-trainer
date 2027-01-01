import {
	loadSnapshot,
	loadSyncCode,
	saveSnapshot,
	saveSyncCode,
	toSnapshot,
	watchChanges
} from '#lib/storage.ts';
import { createCode, deriveKeys, parseCode, seal, type SyncKeys, unseal } from '#lib/sync-code.ts';
import { isSame, mergeSnapshots, type Snapshot } from '#lib/sync-data.ts';

/** How long to wait for more changes before syncing, in milliseconds. */
const SETTLE_TIME = 30_000;
/** How old the last sync has to be to check again when the user comes back. */
const MAX_AGE = 60_000;

/** A failure with a message that's safe to show to the user. */
class SyncError extends Error {}

/** Keeps the user's devices the same, through an encrypted copy that only they can read. */
export class Sync {
	#code = $state(loadSyncCode());
	#error = $state('');
	#syncedAt = $state<number>();
	#running = $state.raw<Promise<void>>();
	#timer: ReturnType<typeof setTimeout> | undefined;
	/** Whether what's saved comes from another device. */
	#applying = false;
	readonly #onapply: () => void;

	/** Calls back when something from another device was saved, which has to be read again. */
	constructor(onapply: () => void) {
		this.#onapply = onapply;
	}

	/** The secret that the devices share. Empty if this one isn't linked. */
	get code() {
		return this.#code;
	}

	get error() {
		return this.#error;
	}

	/** When it last worked since the page was opened, in milliseconds. */
	get syncedAt() {
		return this.#syncedAt;
	}

	get running() {
		return this.#running !== undefined;
	}

	/** Syncs by itself when something changes and when the user comes or goes. Returns a stop. */
	watch(): () => void {
		const handleVisibility = () => {
			if (!document.hidden) this.#refresh();
			else if (this.#timer !== undefined) void this.sync();
		};
		const handleFocus = () => this.#refresh();
		watchChanges(() => this.#schedule());
		document.addEventListener('visibilitychange', handleVisibility);
		window.addEventListener('focus', handleFocus);
		void this.sync();
		return () => {
			this.#unschedule();
			watchChanges(undefined);
			document.removeEventListener('visibilitychange', handleVisibility);
			window.removeEventListener('focus', handleFocus);
		};
	}

	/** Starts an online copy with what's on this device. Returns what went wrong, if anything. */
	async start(): Promise<string | undefined> {
		const code = createCode();
		return this.#try(async () => {
			// There's nothing to download. Asking would make Cloudflare remember that for a while.
			await upload(await deriveKeys(code), loadSnapshot());
			this.#link(code);
			this.#syncedAt = Date.now();
		});
	}

	/** Joins another device. Returns what went wrong, if anything. */
	async join(input: string): Promise<string | undefined> {
		const code = parseCode(input);
		if (!code) return 'Enter the link from your other device.';
		return this.#try(async () => {
			const keys = await deriveKeys(code);
			const remote = await download(keys);
			if (!remote) {
				throw new SyncError('Nothing is stored for this link yet. Try again in a minute.');
			}
			await this.#merge(keys, remote);
			this.#link(code);
			this.#syncedAt = Date.now();
		});
	}

	/** Leaves the online copy and the other devices as they are. */
	leave() {
		this.#unschedule();
		this.#link('');
		this.#syncedAt = undefined;
	}

	/** Reads the code back from local storage, after another tab changed it. */
	reload() {
		this.#code = loadSyncCode();
	}

	/** Waits for the sync that's running, if there is one. */
	async sync(): Promise<void> {
		this.#unschedule();
		if (!this.#code) return;
		this.#running ??= this.#sync().finally(() => (this.#running = undefined));
		return this.#running;
	}

	async #sync() {
		const code = this.#code;
		const error = await this.#try(async () => {
			const keys = await deriveKeys(code);
			const remote = await download(keys);
			// It may have been unlinked in the meantime.
			if (code !== this.#code) return;
			if (remote) await this.#merge(keys, remote);
			else await upload(keys, loadSnapshot());
		});
		if (code !== this.#code) return;
		this.#error = error ?? '';
		if (!error) this.#syncedAt = Date.now();
	}

	/** Nothing can change between reading and saving, because it doesn't wait for anything. */
	async #merge(keys: SyncKeys, remote: Snapshot) {
		const local = loadSnapshot();
		const merged = mergeSnapshots(remote, local);
		if (!isSame(merged, local)) {
			this.#applying = true;
			const saved = saveSnapshot(merged);
			this.#applying = false;
			this.#onapply();
			// Uploading would make the other devices lose what didn't fit.
			if (!saved) throw new SyncError("There isn't enough room in this browser's storage.");
		}
		if (!isSame(merged, remote)) await upload(keys, merged);
	}

	async #try(action: () => Promise<void>): Promise<string | undefined> {
		if (!isSecureContext) return 'Syncing only works over https.';
		try {
			await action();
		} catch (cause) {
			if (!(cause instanceof SyncError)) throw cause;
			return cause.message;
		}
	}

	#link(code: string) {
		this.#code = code;
		this.#error = '';
		saveSyncCode(code);
	}

	#refresh() {
		if (Date.now() - (this.#syncedAt ?? 0) > MAX_AGE) void this.sync();
	}

	#schedule() {
		if (!this.#code || this.#applying) return;
		this.#unschedule();
		this.#timer = setTimeout(() => void this.sync(), SETTLE_TIME);
	}

	#unschedule() {
		clearTimeout(this.#timer);
		this.#timer = undefined;
	}
}

async function download({ id, key }: SyncKeys): Promise<Snapshot | undefined> {
	const response = await request(id);
	if (response.status === 204) return undefined;
	let data: unknown;
	try {
		data = await unseal(key, await response.arrayBuffer());
	} catch (cause) {
		throw new SyncError("The online copy couldn't be read.", { cause });
	}
	const snapshot = toSnapshot(data);
	if (!snapshot) {
		throw new SyncError('Your other device has a newer version of the app. Reload this page.');
	}
	return snapshot;
}

async function upload({ id, key }: SyncKeys, snapshot: Snapshot) {
	await request(id, { method: 'PUT', body: await seal(key, snapshot) });
}

async function request(id: string, options?: RequestInit): Promise<Response> {
	let response: Response;
	try {
		response = await fetch(`/sync/${id}`, options);
	} catch (cause) {
		throw new SyncError("Couldn't connect. It's tried again when you come back.", { cause });
	}
	if (response.ok) return response;
	throw new SyncError(
		response.status === 413
			? 'There is too much data to sync.'
			: `The online copy isn't available (${response.status}). Try again later.`
	);
}
