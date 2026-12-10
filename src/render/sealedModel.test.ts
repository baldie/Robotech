import { describe, expect, it } from 'vitest';
import { seal } from '../core/sealed';
import { readFileSync } from 'node:fs';
import { openSealedModel, SEALED_BYTES, sealedUrl } from './sealedModel';

describe('openSealedModel (#280)', () => {
	const plain = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 9, 9, 9, 9]);

	it('fetches the blob at its url and opens it in memory', async () => {
		const blob = await seal(plain, 'sdf1b');
		const asked: string[] = [];
		const glb = await openSealedModel('sdf1b', async (url) => {
			asked.push(url);
			return new Response(blob.slice().buffer);
		});
		expect(asked).toEqual(['/assets/sealed/sdf1b/model.bin']);
		expect(sealedUrl('sdf1b')).toBe(asked[0]);
		expect(glb).toEqual(plain);
	});

	it('fails on a missing blob, and on one sealed for another model', async () => {
		await expect(
			openSealedModel('sdf1b', async () => new Response('nope', { status: 404 }))
		).rejects.toThrow(/404/);
		const other = await seal(plain, 'other');
		await expect(
			openSealedModel('sdf1b', async () => new Response(other.slice().buffer))
		).rejects.toThrow(/would not open/);
	});
});

describe('SEALED_BYTES (#589)', () => {
	it('weighs each blob as the bake recorded it, so the load bar counts it right', () => {
		const manifest = JSON.parse(readFileSync('public/assets/sealed/sealed.json', 'utf8')) as {
			id: string;
			bytes: number;
		}[];
		expect(SEALED_BYTES).toEqual(Object.fromEntries(manifest.map((e) => [e.id, e.bytes])));
	});
});
