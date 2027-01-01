/** What the data of a sync code is stored under, and the key that it's encrypted with. */
export interface SyncKeys {
	id: string;
	key: CryptoKey;
}

const IV_BYTES = 12;

const toHex = (bytes: Uint8Array) =>
	[...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');

/** Makes a code that can't be guessed. */
export const createCode = () => toHex(crypto.getRandomValues(new Uint8Array(20)));

/** Reads a code, or the one in a link. */
export const parseCode = (input: string): string | undefined =>
	input
		.trim()
		.match(/(?:^|#sync=)([0-9a-f]{40})$/i)?.[1]
		.toLowerCase();

/** The code comes after the #, which browsers don't send to the server. */
export const toLink = (origin: string, code: string) => `${origin}/#sync=${code}`;

/** Derives both from the code, so that the ID doesn't give away the key. */
export async function deriveKeys(code: string): Promise<SyncKeys> {
	const encoder = new TextEncoder();
	const secret = await crypto.subtle.importKey('raw', encoder.encode(code), 'HKDF', false, [
		'deriveBits',
		'deriveKey'
	]);
	const purpose = (info: string) => ({
		name: 'HKDF',
		hash: 'SHA-256',
		salt: encoder.encode('opening-trainer'),
		info: encoder.encode(info)
	});
	return {
		id: toHex(new Uint8Array(await crypto.subtle.deriveBits(purpose('id'), secret, 256))),
		key: await crypto.subtle.deriveKey(
			purpose('key'),
			secret,
			{ name: 'AES-GCM', length: 256 },
			false,
			['encrypt', 'decrypt']
		)
	};
}

/** Compresses and encrypts data. */
export async function seal(key: CryptoKey, data: unknown): Promise<Blob> {
	const json = new Blob([JSON.stringify(data)]);
	const compressed = await pipe(json, new CompressionStream('gzip'));
	const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
	return new Blob([iv, await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, compressed)]);
}

/** Throws if the data was sealed with another key, or changed since. */
export async function unseal(key: CryptoKey, sealed: ArrayBuffer): Promise<unknown> {
	const iv = sealed.slice(0, IV_BYTES);
	const data = sealed.slice(IV_BYTES);
	const compressed = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
	const json = await pipe(new Blob([compressed]), new DecompressionStream('gzip'));
	return JSON.parse(new TextDecoder().decode(json));
}

const pipe = (data: Blob, through: CompressionStream | DecompressionStream) =>
	new Response(data.stream().pipeThrough(through)).arrayBuffer();
