/** The bindings from wrangler.jsonc, as far as they're used. */
declare module 'cloudflare:workers' {
	export const env: {
		SYNC: {
			get(key: string, type: 'arrayBuffer'): Promise<ArrayBuffer | null>;
			put(key: string, value: ArrayBuffer): Promise<void>;
		};
	};
}
