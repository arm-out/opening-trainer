/** The build of Stockfish that vite-plugin-stockfish.ts puts in static/engine. */
export const VERSION = '19.0.2';

/** Where the site serves it from. */
export const BASE = `/engine/${VERSION}`;

/** How big the full engine is. Cloudflare takes files of up to 25 MiB, so it's served in parts. */
export const FULL_SIZE = 99_169_054;
export const PART_SIZE = 25_000_000;
export const PARTS = Math.ceil(FULL_SIZE / PART_SIZE);

export const partName = (part: number) => `full.${part}.bin`;
