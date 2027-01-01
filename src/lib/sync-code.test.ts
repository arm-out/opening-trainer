import { describe, expect, it } from 'vitest';
import { createCode, deriveKeys, parseCode, seal, toLink, unseal } from '#lib/sync-code.ts';

describe('parseCode', () => {
	it('reads codes and links', () => {
		const code = createCode();
		expect(code).toMatch(/^[0-9a-f]{40}$/);
		expect(parseCode(` ${code.toUpperCase()} `)).toBe(code);
		expect(parseCode(toLink('https://example.com', code))).toBe(code);
		for (const input of ['', 'abc', `${code}0`, `#other=${code}`]) {
			expect(parseCode(input)).toBeUndefined();
		}
	});
});

describe('seal', () => {
	it('can only be undone with the same code', async () => {
		const code = createCode();
		const { id, key } = await deriveKeys(code);
		expect(id).toMatch(/^[0-9a-f]{64}$/);
		expect((await deriveKeys(code)).id).toBe(id);

		const sealed = await (await seal(key, { name: 'Caro–Kann' })).arrayBuffer();
		expect(new TextDecoder().decode(sealed)).not.toContain('Caro');
		expect(await unseal((await deriveKeys(code)).key, sealed)).toEqual({ name: 'Caro–Kann' });

		const other = await deriveKeys(createCode());
		expect(other.id).not.toBe(id);
		await expect(unseal(other.key, sealed)).rejects.toThrow();
		new Uint8Array(sealed)[20] ^= 1;
		await expect(unseal(key, sealed)).rejects.toThrow();
	});
});
