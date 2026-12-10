import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isSealed, seal, SEALED_HEADER_BYTES, sealKeyBytes, unseal } from './sealed';

/** A stand-in for a GLB: its magic, then bytes that read as nothing in particular. */
function fakeGlb(length = 4096): Uint8Array {
	const bytes = new Uint8Array(length);
	bytes.set([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0]);
	for (let i = 8; i < length; i++) bytes[i] = (i * 31 + 7) & 0xff;
	return bytes;
}

function contains(haystack: Uint8Array, needle: Uint8Array): boolean {
	outer: for (let i = 0; i + needle.length <= haystack.length; i++) {
		for (let j = 0; j < needle.length; j++) if (haystack[i + j] !== needle[j]) continue outer;
		return true;
	}
	return false;
}

describe('sealed models (#280)', () => {
	it('open to exactly the bytes that were sealed', async () => {
		const plain = fakeGlb();
		const blob = await seal(plain, 'sdf1b');
		expect(await unseal(blob, 'sdf1b')).toEqual(plain);
	});

	it('are no longer a glTF: no magic, no run of the plain bytes, a header of their own', async () => {
		const plain = fakeGlb();
		const blob = await seal(plain, 'sdf1b');
		expect(isSealed(blob)).toBe(true);
		expect(isSealed(plain)).toBe(false);
		expect(new TextDecoder().decode(blob.subarray(0, 4))).toBe('RTSM');
		expect(contains(blob, plain.subarray(0, 4))).toBe(false);
		expect(contains(blob, plain.subarray(100, 132))).toBe(false);
		// Header, ciphertext of the same length, 16-byte tag.
		expect(blob.length).toBe(SEALED_HEADER_BYTES + plain.length + 16);
	});

	it('seal the same bytes to the same blob, so a re-bake does not drift', async () => {
		const plain = fakeGlb();
		expect(await seal(plain, 'sdf1b')).toEqual(await seal(plain, 'sdf1b'));
		const other = fakeGlb();
		other[500] = other[500]! ^ 1;
		const a = await seal(plain, 'sdf1b');
		const b = await seal(other, 'sdf1b');
		// A different nonce for different bytes: never one nonce for two plaintexts.
		expect(a.subarray(8, 20)).not.toEqual(b.subarray(8, 20));
	});

	it('refuse a blob changed by one bit, or opened as another model', async () => {
		const blob = await seal(fakeGlb(), 'sdf1b');
		const flipped = blob.slice();
		flipped[blob.length - 40] = flipped[blob.length - 40]! ^ 1;
		await expect(unseal(flipped, 'sdf1b')).rejects.toThrow(/would not open/);
		const header = blob.slice();
		header[6] = 1;
		await expect(unseal(header, 'sdf1b')).rejects.toThrow(/would not open/);
		await expect(unseal(blob, 'sdf1')).rejects.toThrow(/would not open/);
		await expect(unseal(fakeGlb(), 'sdf1b')).rejects.toThrow(/not a sealed model/);
	});

	it('use a key per model that is not written out in the module', async () => {
		const key = await sealKeyBytes('sdf1b');
		expect(key).toHaveLength(32);
		expect(await sealKeyBytes('other')).not.toEqual(key);
		const source = readFileSync(new URL('./sealed.ts', import.meta.url), 'utf8');
		const hex = Buffer.from(key).toString('hex');
		expect(source.toLowerCase()).not.toContain(hex);
		expect(source).not.toContain(Buffer.from(key).toString('base64'));
		// Nor as the decimal list the pieces are written in.
		expect(source).not.toContain([...key.subarray(0, 4)].join(', '));
	});
});
