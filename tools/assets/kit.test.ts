import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { trianglesFrom } from '../../src/core/city/budget';
import { dressCity, shellLayout } from '../../src/core/city/dressing';
import { ITEM_SIZES, ITEM_TRIANGLES, KIT_IDS, type ItemRef } from '../../src/core/city/kits';
import { CITY } from '../../src/core/city/layout';
import { macrossCity } from '../../src/core/city/levels';
import { carPose, trafficLanes } from '../../src/core/city/traffic';
import { buildCity, triangleCounts } from '../../src/render/city/build';
import { KIT_FILE, KITS_DIR, KITS_MANIFEST, pastel, planKit, type KitEntry } from './kit';
import { KITS } from './kits';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../../..');
const OUT = join(REPO_ROOT, 'public/assets', KITS_DIR);
const committed = JSON.parse(readFileSync(join(OUT, KITS_MANIFEST), 'utf8')) as KitEntry[];

describe('the prop kits (#318)', () => {
	it('are the kits the game names, each committed with its credit', () => {
		expect(KITS.map((k) => k.id).sort()).toEqual([...KIT_IDS].sort());
		expect(committed.map((e) => e.id).sort()).toEqual([...KIT_IDS].sort());
		for (const e of committed) {
			expect(existsSync(join(OUT, e.id, KIT_FILE))).toBe(true);
			expect(readFileSync(join(OUT, e.id, 'license.txt'), 'utf8')).toContain('sketchfab.com');
		}
	});

	it('keep every Sketchfab Standard source out of git, and every private kit under assets/private', () => {
		const tracked = execFileSync('git', ['ls-files', 'assets/private'], {
			cwd: REPO_ROOT,
			encoding: 'utf8'
		});
		expect(tracked).toBe('');
		expect(readFileSync(join(REPO_ROOT, '.gitignore'), 'utf8')).toMatch(/^assets\/private\/$/m);
		for (const k of KITS) {
			expect(k.source.startsWith('assets/private/')).toBe(k.private);
			const licence = readFileSync(join(OUT, k.id, 'license.txt'), 'utf8');
			expect(licence.includes('SKETCHFAB Standard')).toBe(k.private);
		}
	});

	it('are credited in CREDITS.md, every one', () => {
		const credits = readFileSync(join(REPO_ROOT, 'CREDITS.md'), 'utf8');
		for (const k of KITS) {
			const licence = readFileSync(join(OUT, k.id, 'license.txt'), 'utf8');
			const source = /source:\s*(\S+)/.exec(licence)![1]!;
			expect(credits, k.id).toContain(source);
		}
	});

	it('ship small: no texture over its kit size, and 300 KB for them all', () => {
		const total = committed.reduce((n, e) => n + e.bytes, 0);
		expect(total).toBeLessThan(300_000);
		for (const e of committed)
			expect(statSync(join(OUT, e.id, KIT_FILE)).size).toBeLessThan(80_000);
	});

	it('size and triangle tables in core agree with what was baked', () => {
		const baked = committed.reduce((n, e) => n + e.items.length, 0);
		expect(Object.keys(ITEM_SIZES)).toHaveLength(baked);
		expect(Object.keys(ITEM_TRIANGLES)).toHaveLength(baked);
		for (const e of committed)
			for (const item of e.items) {
				const ref = `${e.id}/${item.id}` as ItemRef;
				expect(ITEM_SIZES[ref], ref).toEqual(item.size);
				expect(ITEM_TRIANGLES[ref], ref).toBe(item.triangles);
			}
	});
});

describe('planKit', () => {
	const entry = committed[0]!;
	it('bakes whenever the source is there', () => {
		expect(planKit({ id: 'street', private: true, source: 'x' }, true, entry, true)).toBe('bake');
	});
	it('keeps a private kit as committed when its source is missing, as in CI', () => {
		expect(planKit({ id: 'street', private: true, source: 'x' }, false, entry, true)).toBe('keep');
	});
	it('refuses a private kit with no committed output', () => {
		expect(() =>
			planKit({ id: 'street', private: true, source: 'x' }, false, undefined, false)
		).toThrow(/no baked output/);
		expect(() =>
			planKit({ id: 'street', private: true, source: 'x' }, false, entry, false)
		).toThrow();
	});
	it('never excuses a kit that is not private: a missing source fails as for any asset', () => {
		expect(() => planKit({ id: 'trees', private: false, source: 'x' }, false, entry, true)).toThrow(
			/missing/
		);
	});
});

describe('pastel', () => {
	it('lifts toward white and leaves white alone', () => {
		expect(pastel([1, 1, 1], 0.75, 0.22)).toEqual([1, 1, 1]);
		const [r, g, b] = pastel([1, 0, 0], 0.75, 0.22);
		expect(r).toBeGreaterThan(g!);
		expect(g!).toBeGreaterThan(0.22);
		expect(b!).toBeCloseTo(g!, 5);
	});
});

/**
 * The frame budget with the kits (#318): the shell's triangles (less the kinds
 * the kits draw) plus every kit instance within reach of the worst eye, swept
 * over the whole city at street height, with the traffic where it is at a few
 * moments. Held to the city's own lines (render/city/build.test.ts): 450,000
 * on a desktop, 300,000 on low power, for the heaviest seeds, levels on and off.
 */
describe('the frame budget with the kits', () => {
	const total = (g: ReturnType<typeof buildCity>) =>
		Object.values(triangleCounts(g)).reduce((a, b) => a + b, 0);
	for (const levels of [false, true])
		for (const lowPower of [false, true])
			it(`stays under the line: levels ${levels ? 'on' : 'off'}, ${lowPower ? 'low power' : 'desktop'}`, () => {
				let worst = 0;
				for (const seed of [29, 27, 11]) {
					const layout = macrossCity(seed, { levels });
					const shell = total(buildCity(shellLayout(layout), { lowPower }));
					const placed = dressCity(layout, { lowPower });
					const lanes = trafficLanes(layout);
					const traffic = [0, 20, 40].map((t) =>
						lanes.flatMap((l) => l.cars.map((c) => ({ item: c.item, y: 0, ...carPose(l, c, t) })))
					);
					for (let x = CITY.x0; x <= CITY.x1; x += 60)
						for (let z = CITY.z0; z <= CITY.z1; z += 60) {
							const eye = [x, 2, z] as const;
							const props =
								trianglesFrom(placed, eye, lowPower) +
								Math.max(...traffic.map((cars) => trianglesFrom(cars, eye, lowPower)));
							worst = Math.max(worst, shell + props);
						}
				}
				expect(worst).toBeLessThan(lowPower ? 300_000 : 450_000);
			});
});
