import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPAIR } from '../depot/repair';
import { HOLD_MS } from '../input/tapHold';
import { STEP_MS } from '../loop';
import { HOLDS, holdMs, holdProgress, stepHold, type Hold } from './hold';

describe('the shared hold (#1764)', () => {
	it("keeps today's times, unchanged: a table, not new tuning", () => {
		expect(HOLDS).toEqual({ press: 350, repair: 5000 });
		expect(holdMs('repair')).toBe(5000);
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

	it('nothing outside the table reads the repair’s hold time', () => {
		// REPAIR.holdMs stays written until PR #1746 (#1730) lands, untouched so
		// the two merge cleanly; the lift's follow-up deletes it. Until then it
		// must match, and nothing may read it.
		expect(REPAIR.holdMs).toBe(HOLDS.repair);
		const code = (path: string) =>
			readFileSync(path, 'utf8')
				.replace(/\/\*[\s\S]*?\*\//g, '')
				.replace(/\/\/.*$/gm, '');
		const readers = sources('src').filter(
			(path) =>
				/REPAIR\.holdMs|repair\.tuning\.holdMs/.test(code(path)) ||
				(path.endsWith('depot/repair.ts') && /\.holdMs\b/.test(code(path)))
		);
		expect(readers).toEqual([]);
	});
});
