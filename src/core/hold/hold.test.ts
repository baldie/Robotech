import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPAIR } from '../depot/repair';
import { HOLD_MS } from '../input/tapHold';
import { STEP_MS } from '../loop';
import { LIFT } from '../spacy/lift';
import { HOLDS, holdMs, holdProgress, stepHold, type Hold } from './hold';

describe('the shared hold (#1764)', () => {
	it("keeps today's times, unchanged: a table, not new tuning", () => {
		expect(HOLDS).toEqual({
			press: 350,
			repair: 5000,
			lift: 350,
			beacon: 350,
			mine: 350,
			throw: 350,
			pull: 2000,
			salvage: 2500,
			uncover: 1200,
			mend: 2500,
			take: 700,
			fill: 500
		});
		expect(holdMs('repair')).toBe(5000);
		// The lift's is Battloid to Fighter's, from the press (#1842): tied to the press threshold.
		expect(holdMs('lift')).toBe(HOLDS.press);
	});

	it('fills while held, stays where it was when let go, and is done on the tick it fills', () => {
		let h: Hold = { action: 'press', heldMs: 0 };
		h = stepHold(h, true, 100).hold;
		expect(holdProgress(h)).toBeCloseTo(100 / 350);
		expect(stepHold(h, false, 100).hold).toBe(h);
		let done = false;
		let ms = 100;
		while (!done) {
			const s = stepHold(h, true, STEP_MS);
			h = s.hold;
			done = s.done;
			ms += STEP_MS;
		}
		expect(ms).toBeGreaterThanOrEqual(HOLDS.press);
		expect(ms).toBeLessThan(HOLDS.press + STEP_MS + 1e-9);
		expect(h.heldMs).toBe(0);
		expect(holdProgress(null)).toBe(0);
		expect(holdProgress({ action: 'repair', heldMs: 9e9 })).toBe(1);
	});
});

/** Every source file under `dir`, tests left out. */
function sources(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return sources(path);
		return /\.ts$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
	});
}

describe('every held action is in the table (#1764)', () => {
	it('the press threshold is the table’s', () => {
		expect(HOLD_MS).toBe(HOLDS.press);
		expect(readFileSync('src/core/input/tapHold.ts', 'utf8')).toMatch(
			/export const HOLD_MS = HOLDS\.press;/
		);
	});

	it('no player hold keeps a time of its own: not the repair, the lift or a Use hold', () => {
		// #1730's USE_HOLD_MS (core/input/useHold) and each tuning's holdMs are gone.
		expect(existsSync('src/core/input/useHold.ts')).toBe(false);
		expect('holdMs' in REPAIR).toBe(false);
		expect('holdMs' in LIFT).toBe(false);
	});

	it('no source outside the table writes or reads a player hold’s time', () => {
		const code = (path: string) =>
			readFileSync(path, 'utf8')
				.replace(/\/\*[\s\S]*?\*\//g, '')
				.replace(/\/\/.*$/gm, '');
		// The player's held actions live in these folders: input (the press), the
		// depot (the repair), the hangar's lift. A hold time written there as a
		// number, or a time read from anywhere but `HOLDS`, is one outside the table.
		const held = ['src/core/input', 'src/core/depot', 'src/core/spacy'].flatMap(sources);
		const written = held.filter((path) =>
			/\b\w*HOLD\w*\s*=\s*\d|\bholdMs\s*:\s*\d/.test(code(path))
		);
		expect(written).toEqual([]);
		const readers = sources('src').filter((path) =>
			/\bUSE_HOLD_MS\b|input\/useHold|REPAIR\.holdMs|LIFT\.holdMs|(repair|spacy)\??\.tuning\??\.holdMs/.test(
				code(path)
			)
		);
		expect(readers).toEqual([]);
		// The repair and the lift time their holds through the shared hold.
		expect(code('src/core/depot/repair.ts')).toMatch(/stepHold\(/);
		expect(code('src/core/spacy/lift.ts')).toMatch(/stepHold\(/);
		expect(code('src/core/depot/repair.ts')).not.toMatch(/\.holdMs\b/);
		expect(code('src/core/spacy/lift.ts')).not.toMatch(/\.holdMs\b/);
	});
});
