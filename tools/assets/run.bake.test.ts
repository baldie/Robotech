import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { MODELS } from './config';
import { hashFile } from './manifest';
import { runPipeline } from './run';

// The outDir guard resolves against the repo root, so the test must too, or it
// only passes when vitest happens to run from the repo root.
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

async function listFiles(dir: string, prefix = ''): Promise<string[]> {
	const out: string[] = [];
	for (const e of await readdir(join(dir, prefix), { withFileTypes: true })) {
		const rel = prefix ? `${prefix}/${e.name}` : e.name;
		if (e.isDirectory()) out.push(...(await listFiles(dir, rel)));
		else out.push(rel);
	}
	return out.sort();
}

async function hashTree(dir: string): Promise<Record<string, string>> {
	const result: Record<string, string> = {};
	for (const f of await listFiles(dir)) result[f] = await hashFile(join(dir, f));
	return result;
}

const made: string[] = [];
const scratch = async () => {
	const dir = await mkdtemp(join(tmpdir(), 'assets-'));
	made.push(dir);
	return dir;
};
afterAll(async () => {
	await Promise.all(made.map((d) => rm(d, { recursive: true, force: true })));
});

describe('runPipeline', () => {
	it('produces byte-identical output across two consecutive runs', async () => {
		const a = await scratch();
		const b = await scratch();
		await runPipeline({ models: ['veritech'], outDir: a });
		await runPipeline({ models: ['veritech'], outDir: b });
		const first = await hashTree(a);
		expect(Object.keys(first).length).toBeGreaterThan(0);
		expect(await hashTree(b)).toEqual(first);
	});

	it('reports a budget failure when the slice outweighs the limit', async () => {
		const out = await scratch();
		const tight = await runPipeline({ models: ['veritech'], outDir: out, budgetBytes: 1 });
		expect(tight.budget.map((f) => f.check)).toEqual(['budget']);
		const roomy = await runPipeline({ models: ['veritech'], outDir: out });
		expect(roomy.budget).toEqual([]);
	});

	it('emits one manifest entry per configured variant', async () => {
		const out = await scratch();
		const { entries } = await runPipeline({ models: ['veritech', 'sdf1'], outDir: out });
		const expected = MODELS.filter((m) => m.id === 'veritech' || m.id === 'sdf1').flatMap((m) =>
			Object.keys(m.variants).map((v) => `${m.id}/${v}`)
		);
		expect(entries.map((e) => `${e.id}/${e.variant}`).sort()).toEqual(expected.sort());
		const onDisk = JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8')) as unknown[];
		expect(onDisk).toHaveLength(expected.length);
	});

	it('restricts work to the ids given in opts.models', async () => {
		const out = await scratch();
		const { entries } = await runPipeline({ models: ['sdf1'], outDir: out });
		expect(new Set(entries.map((e) => e.id))).toEqual(new Set(['sdf1']));
		expect(await readdir(out)).toEqual(['manifest.json', 'sdf1']);
	});

	it('records facts measured on the veritech output', async () => {
		const out = await scratch();
		const { entries } = await runPipeline({ models: ['veritech'], outDir: out });
		const [entry] = entries;
		// veritech is under its triangle budget, so the output matches the source.
		expect(entry?.sourceTriangles).toBe(19669);
		expect(entry?.triangles).toBe(19669);
		expect(entry?.primitives).toBe(2);
		expect(entry?.images).toBe(0);
	});

	it('records the output facts, not the source facts, for a simplified model', async () => {
		const out = await scratch();
		const [entry] = (await runPipeline({ models: ['meltrandi'], outDir: out })).entries;
		expect(entry?.sourceTriangles).toBe(473542);
		expect(entry?.triangles).toBeLessThan(44000);
		// pruneMaps drops all but the baseColor maps, extension slots included:
		// the albedo lives on KHR_materials_pbrSpecularGlossiness as diffuseTexture
		// and is the only map that survives keepMaps ['baseColor'].
		expect(entry?.images).toBe(1);
		expect(entry?.images).toBe(entry?.outputs.filter((o) => o.endsWith('.webp')).length);
	});

	/**
	 * Carried from task 3's review: the unit tests only prove the texture stages
	 * never *create* a texture. veritech has no images at all, and a glTF that
	 * declares a texture extension it does not use is refused outright by some
	 * loaders, so this asserts on the bytes that ship.
	 */
	it('ships veritech with no images and no texture extension', async () => {
		const out = await scratch();
		await runPipeline({ models: ['veritech'], outDir: out });
		const gltf = JSON.parse(
			await readFile(join(out, 'veritech', 'slice', 'scene.gltf'), 'utf8')
		) as { images?: unknown[]; extensionsUsed?: string[]; extensionsRequired?: string[] };
		expect(gltf.images).toBeUndefined();
		expect(gltf.extensionsUsed ?? []).not.toContain('EXT_texture_webp');
		expect(gltf.extensionsRequired ?? []).not.toContain('EXT_texture_webp');
	});

	/**
	 * The plan's standing risk, asserted on the real pipeline rather than on a
	 * hand-composed document: `join` only merges siblings and skips skinned
	 * nodes, so joining before baking would merge nothing at all and leave the
	 * 201 parts stacked on the origin. Both numbers below are only reachable
	 * from bake-then-join.
	 */
	it('bakes the hero before it joins it', async () => {
		const out = await scratch();
		const { entries } = await runPipeline({ models: ['vermillion'], outDir: out });
		const slice = entries.find((e) => e.variant === 'slice');
		// 54 joined, plus 12 the gear keeps apart on its own pivots (#229).
		expect(slice?.primitives).toBe(66);
		expect(slice?.triangles).toBe(147_493);
		// The rig keeps all 201, which is what makes the slice figure meaningful.
		expect(entries.find((e) => e.variant === 'rig')?.primitives).toBe(201);
		// The Guardian variant keeps its 32 transform pivots apart (#218, #258).
		expect(entries.find((e) => e.variant === 'guardian')?.primitives).toBe(151);
		// Battloid keeps the whole transform's 43 (#219).
		expect(entries.find((e) => e.variant === 'battloid')?.primitives).toBe(177);
		// Their lite forms fold the flat colours into one material first (#258).
		expect(entries.find((e) => e.variant === 'guardian-lite')?.primitives).toBe(83);
		expect(entries.find((e) => e.variant === 'battloid-lite')?.primitives).toBe(95);
	}, 240_000); // vermillion bakes and samples four transformable variants

	it('returns a findings record for every variant it processed', async () => {
		const out = await scratch();
		const { entries, findings } = await runPipeline({ models: ['veritech', 'sdf1'], outDir: out });
		expect(findings.map((f) => `${f.id}/${f.variant}`)).toEqual(
			entries.map((e) => `${e.id}/${e.variant}`)
		);
	});

	it('copies the CC-BY credit beside the output', async () => {
		const out = await scratch();
		const [entry] = (await runPipeline({ models: ['veritech'], outDir: out })).entries;
		expect(entry?.outputs).toContain('license.txt');
	});

	it('refuses an outDir inside assets/source', async () => {
		await expect(
			runPipeline({ models: ['veritech'], outDir: join(REPO_ROOT, 'assets/source/x') })
		).rejects.toThrow(/read-only/);
	});

	it('throws on an unknown model id', async () => {
		const out = await scratch();
		await expect(runPipeline({ models: ['nope'], outDir: out })).rejects.toThrow(/unknown model/);
	});
});
