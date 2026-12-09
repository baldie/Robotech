import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ITEM_SIZES, ITEM_TRIANGLES, KIT_IDS, type ItemRef } from '../../src/core/city/kits';
import { LINE, worstFrame } from './budgetSweep';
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
 * The frame budget with the kits (#318), in the edit loop: the heaviest frame
 * the full sweep (kit-budget.bake.test.ts) finds, seed 29 with levels on, held
 * to the city's lines. Re-pin the eyes if the sweep moves its worst frame.
 */
describe('the frame budget with the kits', () => {
	it('holds the worst frame under the desktop line', () => {
		const worst = worstFrame(29, true, false, [
			[-660, -40],
			[360, -40]
		]);
		expect(worst.triangles).toBeLessThan(LINE.desktop);
	});
	it('holds the worst low-power frame under its line', () => {
		expect(worstFrame(29, true, true, [[-660, -40]]).triangles).toBeLessThan(LINE.lowPower);
	});
});
