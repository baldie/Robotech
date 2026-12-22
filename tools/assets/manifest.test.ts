import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hashFile, writeManifest } from './manifest';
import type { ManifestEntry } from './manifest';
import type { VariantConfig } from './config';

const settings: VariantConfig = {
	targetTriangles: null,
	maxTriangles: null,
	pivot: 'centre',
	maxTextureSize: 1024,
	keepMaps: ['baseColor'],
	join: false,
	bakePose: false,
	compress: 'none',
	textureCompress: 'webp'
};

function entry(id: string, variant: 'slice' | 'rig'): ManifestEntry {
	return {
		id,
		variant,
		source: `assets/source/${id}/scene.gltf`,
		sourceHash: '0123456789abcdef',
		outputs: ['scene.gltf'],
		bytes: 1,
		sourceTriangles: 5,
		triangles: 2,
		primitives: 3,
		images: 4,
		settings
	};
}

describe('manifest', () => {
	it('hashes a file to a stable 16-char hex digest', async () => {
		const dir = await mkdtemp(join(tmpdir(), 'manifest-'));
		const file = join(dir, 'a.bin');
		await writeFile(file, Buffer.from([1, 2, 3, 4]));
		const first = await hashFile(file);
		const second = await hashFile(file);
		expect(first).toMatch(/^[0-9a-f]{16}$/);
		expect(second).toBe(first);
	});

	it('writes entries sorted by id then variant', async () => {
		const dir = await mkdtemp(join(tmpdir(), 'manifest-'));
		const path = join(dir, 'manifest.json');
		await writeManifest([entry('b', 'slice'), entry('a', 'slice'), entry('a', 'rig')], path);
		const parsed = JSON.parse(await readFile(path, 'utf8')) as ManifestEntry[];
		expect(parsed.map((e) => `${e.id}/${e.variant}`)).toEqual(['a/rig', 'a/slice', 'b/slice']);
	});

	it('writes the same bytes regardless of input order', async () => {
		const dir = await mkdtemp(join(tmpdir(), 'manifest-'));
		const one = join(dir, 'one.json');
		const two = join(dir, 'two.json');
		await writeManifest([entry('a', 'slice'), entry('b', 'slice')], one);
		await writeManifest([entry('b', 'slice'), entry('a', 'slice')], two);
		expect(await readFile(one, 'utf8')).toBe(await readFile(two, 'utf8'));
	});
});
