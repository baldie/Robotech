// The SD Macross figures (#436, #2047): four of tipatat's "SD Macross
// Collection" (CC-BY-4.0), baked as the `sd_macross` kit. The files
// themselves are loaded in sd-macross.bake.test.ts; this holds the config,
// the committed manifest, the core tables and the credit.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ITEM_SIZES, ITEM_TRIANGLES, VIEWER_KITS } from '../../src/core/city/kits';
import { KITS_DIR, KITS_MANIFEST, type KitEntry } from './kit';
import { KITS } from './kits';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../../..');
const OUT = join(REPO_ROOT, 'public/assets', KITS_DIR);
const entry = (JSON.parse(readFileSync(join(OUT, KITS_MANIFEST), 'utf8')) as KitEntry[]).find(
	(e) => e.id === 'sd_macross'
);

/** Full-size heights, metres (Canon.md, The battle pods; Female and Male Power Armor). */
const HEIGHTS = { regult: 18.67, glaug: 16.55, miriya: 16.75, battlesuit: 16.4 } as const;
const CREDIT =
	'This work is based on "SD Macross Collection" (https://sketchfab.com/3d-models/sd-macross-collection-683d29bd5a974b7cb5a757a1769f3b73) by tipatat (https://sketchfab.com/tipatat) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)';

describe('the SD Macross kit (#436)', () => {
	it('has its four figures in the config, each from its own glb, kept as cut', () => {
		const kit = KITS.find((k) => k.id === 'sd_macross')!;
		expect(kit.source).toBe('assets/source/sd_macross/');
		expect(kit.private).toBe(false);
		// The origin the extraction put between the feet, the scale it gave: kept.
		expect(kit.origin).toBe('pack');
		expect(kit.scale).toBe(1);
		expect(kit.items.map((i) => [i.id, i.file])).toEqual([
			['regult', 'regult.glb'],
			['glaug', 'glaug.glb'],
			['miriya', 'miriya.glb'],
			['battlesuit', 'battlesuit.glb']
		]);
	});

	it('is baked and committed: four items, one draw each, at full-size height', () => {
		expect(entry).toBeDefined();
		expect(entry!.outputs).toEqual(['license.txt', 'scene.glb']);
		expect(entry!.items.map((i) => i.id)).toEqual(['regult', 'glaug', 'miriya', 'battlesuit']);
		// Joined by material and baked to vertex colours: one primitive an item.
		expect(entry!.primitives).toBe(4);
		for (const item of entry!.items) {
			const [w, h, d] = item.size;
			expect(h, item.id).toBeCloseTo(HEIGHTS[item.id as keyof typeof HEIGHTS], 2);
			// SD proportions: squat, but never wider or deeper than about its height.
			expect(w, item.id).toBeLessThan(h);
			expect(d, item.id).toBeLessThan(h * 1.1);
			// Light enough to draw whole: no lite form needed.
			expect(item.triangles, item.id).toBeGreaterThan(5_000);
			expect(item.triangles, item.id).toBeLessThan(10_000);
		}
		expect(entry!.bytes).toBeLessThan(80_000);
	});

	it('is in the core tables, and drawn by no run, only the viewer', () => {
		expect(VIEWER_KITS).toEqual(['sd_macross']);
		for (const item of entry!.items) {
			expect(ITEM_SIZES[`sd_macross/${item.id}`]).toEqual(item.size);
			expect(ITEM_TRIANGLES[`sd_macross/${item.id}`]).toBe(item.triangles);
		}
	});

	it("ships the author's licence beside it and is credited verbatim in CREDITS.md", () => {
		const licence = readFileSync(join(OUT, 'sd_macross', 'license.txt'), 'utf8');
		expect(licence).toContain(CREDIT);
		expect(licence).toBe(
			readFileSync(join(REPO_ROOT, 'assets/source/sd_macross/license.txt'), 'utf8')
		);
		const credits = readFileSync(join(REPO_ROOT, 'CREDITS.md'), 'utf8');
		expect(credits).toContain(`> ${CREDIT}`);
		expect(credits).toContain('`assets/source/sd_macross` — CC-BY-4.0');
	});
});
