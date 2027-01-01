import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { VariantConfig, VariantName } from './config';
import type { ManifestEntry } from './manifest';
import { SLICE_BUDGET_BYTES, checkBudget, checkEarthBudget, checkLiteSizes } from './run';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../../..');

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

function entry(id: string, variant: VariantName, bytes: number): ManifestEntry {
	return {
		id,
		variant,
		source: `assets/source/${id}/scene.gltf`,
		sourceHash: '0123456789abcdef',
		outputs: ['scene.gltf'],
		bytes,
		sourceTriangles: 5,
		triangles: 2,
		primitives: 1,
		images: 0,
		settings
	};
}

/** The single failure checkBudget is expected to return, failing the test if it is not exactly one. */
function onlyFinding(entries: ManifestEntry[], limit: number) {
	const findings = checkBudget(entries, limit);
	expect(findings).toHaveLength(1);
	return findings[0]!;
}

describe('checkBudget', () => {
	it('fails when slice-variant outputs exceed 10 MB in total', () => {
		const entries = [entry('a', 'slice', 6_000_000), entry('b', 'slice', 4_000_001)];
		const finding = onlyFinding(entries, 10_000_000);
		expect(finding.severity).toBe('fail');
		expect(finding.check).toBe('budget');
		expect(finding.detail).toContain('10000001');
	});

	it('passes at exactly the limit', () => {
		const entries = [entry('a', 'slice', 6_000_000), entry('b', 'slice', 4_000_000)];
		expect(checkBudget(entries, 10_000_000)).toEqual([]);
	});

	it('ignores rig variants, which do not ship with the slice', () => {
		const entries = [entry('a', 'slice', 1_000), entry('a', 'rig', 50_000_000)];
		expect(checkBudget(entries, 10_000_000)).toEqual([]);
	});

	it('ignores lite variants, which a low-power device loads instead of the slice (#212)', () => {
		const entries = [entry('a', 'slice', 9_000_000), entry('a', 'lite', 2_000_000)];
		expect(checkBudget(entries, 10_000_000)).toEqual([]);
	});

	it('ignores a picked model, which only someone who picks it fetches (#3246)', () => {
		const entries = [entry('a', 'slice', 9_000_000), entry('b', 'picked', 2_000_000)];
		expect(checkBudget(entries, 10_000_000)).toEqual([]);
	});

	it('weighs what Earth loads by itself: its own variants, its slices and the hero (#3428)', () => {
		const entries = [
			entry('new-veritech', 'battloid', 3_000_000),
			entry('new-veritech', 'battloid-lite', 2_000_000),
			entry('vermillion', 'battloid', 9_000_000),
			entry('vermillion', 'rig', 50_000_000),
			entry('cyclone', 'slice', 1_000_000),
			entry('meltrandi', 'slice', 9_000_000),
			entry('rand-cyclone', 'earth', 1_000_000)
		];
		expect(checkEarthBudget(entries, 5_000_000)).toEqual([]);
		expect(checkEarthBudget(entries, 4_999_999)[0]!.detail).toContain('5000000');
	});

	it('Earth’s models are within the budget as committed (#3428)', () => {
		const entries = JSON.parse(
			readFileSync(join(REPO_ROOT, 'public/assets/manifest.json'), 'utf8')
		) as ManifestEntry[];
		expect(entries.filter((e) => e.variant === 'earth').length).toBeGreaterThan(0);
		expect(checkEarthBudget(entries, SLICE_BUDGET_BYTES)).toEqual([]);
	});

	it('charges today’s slice for the craft flown now, which is no heavier, on a PC or a phone (#4342)', () => {
		const entries = JSON.parse(
			readFileSync(join(REPO_ROOT, 'public/assets/manifest.json'), 'utf8')
		) as ManifestEntry[];
		const bytes = (id: string, variant: string) =>
			entries.find((e) => e.id === id && e.variant === variant)!.bytes;
		const slice = bytes('vermillion', 'slice');
		expect(bytes('new-veritech', 'battloid')).toBeLessThanOrEqual(slice);
		expect(bytes('new-veritech', 'battloid-lite')).toBeLessThanOrEqual(slice);
	});

	it('says the total is slice-only, and does not count rig bytes in it', () => {
		const entries = [entry('a', 'slice', 11_000_000), entry('a', 'rig', 5_000_000)];
		const detail = onlyFinding(entries, 10_000_000).detail;
		expect(detail).toContain('slice-only');
		expect(detail).toContain('11000000');
		expect(detail).not.toContain('16000000');
	});

	it('names the largest contributors in the failure detail', () => {
		const entries = [
			entry('tiny', 'slice', 100),
			entry('big', 'slice', 7_000_000),
			entry('mid', 'slice', 3_000_000),
			entry('small', 'slice', 500),
			entry('huge', 'rig', 99_000_000)
		];
		const detail = onlyFinding(entries, 5_000_000).detail;
		expect(detail).toContain('big/slice');
		expect(detail).toContain('7000000');
		expect(detail.indexOf('big/slice')).toBeLessThan(detail.indexOf('mid/slice'));
		expect(detail).toContain('mid/slice');
		expect(detail).not.toContain('huge');
	});
});

/**
 * `checkBudget` leaves out what a first load must also fetch: the Draco
 * decoder pair (or the single non-WebAssembly decoder) and the manifest. Its
 * docblock says both sums stay under the budget; this is what would fail if
 * they did not. Every figure is summed from the committed manifest and the
 * files on disk, none is typed in, so adding a model needs no edit here.
 */
describe('the uncounted mandatory fetches checkBudget names', () => {
	function size(...parts: string[]): number {
		return statSync(join(REPO_ROOT, ...parts)).size;
	}

	it('a first load, with the decoders and the manifest, stays under the slice limit', () => {
		const entries = JSON.parse(
			readFileSync(join(REPO_ROOT, 'public/assets/manifest.json'), 'utf8')
		) as ManifestEntry[];
		const slice = entries.filter((e) => e.variant === 'slice').reduce((sum, e) => sum + e.bytes, 0);
		const manifest = size('public/assets/manifest.json');
		const fetched =
			slice +
			size('public/decoders/draco_wasm_wrapper_gltf.js') +
			size('public/decoders/draco_decoder_gltf.wasm') +
			manifest;
		const noWasm = slice + size('public/decoders/draco_decoder_gltf.js') + manifest;
		expect(fetched).toBeLessThan(SLICE_BUDGET_BYTES);
		expect(noWasm).toBeLessThan(SLICE_BUDGET_BYTES);
	});

	it('the slice limit is 10,000,000 bytes', () => {
		expect(SLICE_BUDGET_BYTES).toBe(10_000_000);
	});

	it('public/decoders weighs what it did when the budget note was written', () => {
		const dir = join(REPO_ROOT, 'public/decoders');
		const total = readdirSync(dir).reduce((sum, name) => sum + statSync(join(dir, name)).size, 0);
		expect(total).toBe(801_717);
	});

	it('the Draco decoder files weigh what they did when the budget note was written', () => {
		expect(size('public/decoders/draco_wasm_wrapper_gltf.js')).toBe(58_569);
		expect(size('public/decoders/draco_decoder_gltf.wasm')).toBe(192_420);
		expect(size('public/decoders/draco_decoder_gltf.js')).toBe(512_600);
	});

	it('the decoder files the budget names exist', () => {
		const names = readdirSync(join(REPO_ROOT, 'public/decoders'));
		for (const name of [
			'draco_wasm_wrapper_gltf.js',
			'draco_decoder_gltf.wasm',
			'draco_decoder_gltf.js'
		])
			expect(names).toContain(name);
	});

	it('no slice is meshopt, which is why meshopt is not mandatory', async () => {
		const { MODELS } = await import('./config');
		const draco = MODELS.filter((m) => m.variants.slice?.compress === 'draco');
		const meshoptSlices = MODELS.filter((m) => m.variants.slice?.compress === 'meshopt');
		expect(draco.length).toBeGreaterThan(0);
		expect(meshoptSlices).toEqual([]);
	});
});

/**
 * #213 review: a low-power device loads a model's `lite` instead of its
 * slice, and the budget leaves `lite` out on the strength of it being the
 * lighter of the two. Nothing held that; this does.
 */
describe('checkLiteSizes', () => {
	it('passes a lite no heavier than its slice', () => {
		const entries = [entry('a', 'slice', 1_000), entry('a', 'lite', 1_000)];
		expect(checkLiteSizes(entries)).toEqual([]);
	});

	it('fails a lite heavier than its slice, naming both sizes', () => {
		const findings = checkLiteSizes([entry('a', 'slice', 1_000), entry('a', 'lite', 1_001)]);
		expect(findings).toHaveLength(1);
		expect(findings[0]!.severity).toBe('fail');
		expect(findings[0]!.detail).toContain('a/lite 1001');
		expect(findings[0]!.detail).toContain('1000');
	});

	it('fails a lite with no slice to stand in for', () => {
		expect(checkLiteSizes([entry('b', 'lite', 10)])).toHaveLength(1);
	});

	it('holds for the committed manifest', () => {
		const entries = JSON.parse(
			readFileSync(join(REPO_ROOT, 'public/assets/manifest.json'), 'utf8')
		) as ManifestEntry[];
		expect(entries.some((e) => e.variant === 'lite')).toBe(true);
		expect(checkLiteSizes(entries)).toEqual([]);
	});
});

describe('the hero guardian variant (#218, #252 review)', () => {
	/**
	 * Its pivots cannot be merged further: join already merges each pivot's
	 * meshes by material, and most of the 39 pivots carry several of the
	 * model's ~50 materials. So the draw count is pinned here: a change that
	 * splits more parts shows up as a failing number, not as a slow phone.
	 * The low-power form is guardian-lite, below.
	 */
	it('draws in 151 primitives against the slice 66, and stays near the slice in bytes', () => {
		const entries = JSON.parse(
			readFileSync(join(REPO_ROOT, 'public/assets/manifest.json'), 'utf8')
		) as ManifestEntry[];
		const find = (variant: string) =>
			entries.find((e) => e.id === 'vermillion' && e.variant === variant)!;
		expect(find('guardian').primitives).toBe(151);
		expect(find('slice').primitives).toBe(66);
		expect(find('guardian').bytes).toBeLessThan(find('slice').bytes * 1.2);
	});

	/**
	 * Battloid (#219) keeps every part the whole transform moves: 43 pivots,
	 * 26 more draws than Guardian. Loaded only with Battloid mode on, instead
	 * of the guardian variant.
	 */
	it('battloid draws in 177 primitives, and stays near the slice in bytes', () => {
		const entries = JSON.parse(
			readFileSync(join(REPO_ROOT, 'public/assets/manifest.json'), 'utf8')
		) as ManifestEntry[];
		const find = (variant: string) =>
			entries.find((e) => e.id === 'vermillion' && e.variant === variant)!;
		expect(find('battloid').primitives).toBe(177);
		expect(find('battloid').bytes).toBeLessThan(find('slice').bytes * 1.2);
	});

	/**
	 * The lite forms (#258), which a low-power device loads instead: the same
	 * pivots and clip, with the materials that differ only in colour (and in
	 * roughness by at most 0.15) folded into one, the colour on the vertices.
	 * 33 of the hero's 47 materials are flat colours, so most pivots drop to a
	 * single draw. No byte limit of their own beyond the slice's: the merge
	 * makes them lighter than the variants they stand in for.
	 */
	it('guardian-lite draws in 83 and battloid-lite in 95, and neither outweighs its full form', () => {
		const entries = JSON.parse(
			readFileSync(join(REPO_ROOT, 'public/assets/manifest.json'), 'utf8')
		) as ManifestEntry[];
		const find = (variant: string) =>
			entries.find((e) => e.id === 'vermillion' && e.variant === variant)!;
		expect(find('guardian-lite').primitives).toBe(83);
		expect(find('battloid-lite').primitives).toBe(95);
		expect(find('guardian-lite').bytes).toBeLessThanOrEqual(find('guardian').bytes);
		expect(find('battloid-lite').bytes).toBeLessThanOrEqual(find('battloid').bytes);
	});

	/** Every part the transform moves on the full form moves on the lite one, by the same clip. */
	it.each([
		['guardian', 'guardian-lite'],
		['battloid', 'battloid-lite']
	])('%s and %s animate the same pivots', (full, lite) => {
		type Gltf = {
			nodes: { name: string }[];
			animations: { name: string; channels: { target: { node: number; path: string } }[] }[];
		};
		const targets = (variant: string) => {
			const gltf = JSON.parse(
				readFileSync(join(REPO_ROOT, 'public/assets/vermillion', variant, 'scene.gltf'), 'utf8')
			) as Gltf;
			return gltf.animations.flatMap((a) =>
				a.channels.map((c) => `${a.name} ${gltf.nodes[c.target.node]!.name} ${c.target.path}`)
			);
		};
		expect(targets(lite).sort()).toEqual(targets(full).sort());
		expect(targets(lite).length).toBeGreaterThan(60);
	});
});
