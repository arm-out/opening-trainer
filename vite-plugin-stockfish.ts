import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Plugin } from 'vite';
import { PART_SIZE, PARTS, partName, VERSION } from './src/lib/stockfish.ts';

const RELEASE = `https://github.com/nmrugg/stockfish.js/releases/download/v${VERSION}`;
const OUTPUT = path.resolve(import.meta.dirname, 'static/engine');

/** The files to get from the release, with their SHA-256. */
const FILES = {
	'lite.js': {
		source: 'stockfish-19-lite-single.js',
		hash: '2ecba87750dc4dbd47085c1975610980f0cedba87ebab2e47a91f43ba5c3404c'
	},
	'lite.wasm': {
		source: 'stockfish-19-lite-single.wasm',
		hash: 'ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de'
	},
	'full.js': {
		source: 'stockfish-19-single.js',
		hash: 'e0e7d840d43fdd3070ff90390573dc75f89ff36798ac94b9daf1e5a83343fd08'
	},
	'full.wasm': {
		source: 'stockfish-19-single.wasm',
		hash: '991bede2f253ebb08ff01fcc48270f4b9c8e66b12d5bd5f8d6f52eb3e3b3a740'
	}
};

/** Downloads Stockfish for the site to serve, unless it's already there. */
export function stockfish(): Plugin {
	let done: Promise<void> | undefined;
	return {
		name: 'stockfish',
		async buildStart() {
			if (process.env.VITEST) return;
			try {
				await (done ??= install());
			} catch (cause) {
				// Everything but the game review works without it.
				if (this.meta.watchMode) this.warn(`Couldn't get Stockfish: ${String(cause)}`);
				else throw cause;
			}
		}
	};
}

async function install() {
	const output = path.join(OUTPUT, VERSION);
	if (await exists(output)) return;
	await mkdir(OUTPUT, { recursive: true });
	// Moved into place once it's complete, so a failed download leaves nothing behind.
	const temporary = await mkdtemp(path.join(OUTPUT, 'download-'));
	try {
		await Promise.all(
			Object.entries(FILES).map(async ([name, { source, hash }]) => {
				const data = await download(`${RELEASE}/${source}`, hash);
				if (name !== 'full.wasm') return writeFile(path.join(temporary, name), data);
				for (let part = 0; part < PARTS; part++) {
					const start = part * PART_SIZE;
					const file = path.join(temporary, partName(part));
					await writeFile(file, data.subarray(start, start + PART_SIZE));
				}
			})
		);
		await rename(temporary, output).catch(async (cause) => {
			// Another process can have been first.
			if (!(await exists(output))) throw cause;
		});
	} finally {
		await rm(temporary, { recursive: true, force: true });
	}
}

async function download(url: string, hash: string) {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`${url} returned ${response.status}`);
	const data = Buffer.from(await response.arrayBuffer());
	if (createHash('sha256').update(data).digest('hex') !== hash) {
		throw new Error(`${url} isn't the expected file`);
	}
	return data;
}

async function exists(file: string) {
	return stat(file).then(
		() => true,
		() => false
	);
}
