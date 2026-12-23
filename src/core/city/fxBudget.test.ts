import { describe, expect, it } from 'vitest';
import {
	claimFx,
	cityLine,
	FX_BUDGET,
	FX_SHARES,
	fxShare,
	fxSpare,
	fxSpent,
	LINE,
	type FxPool
} from './fxBudget';
import { STAGE_SMOKE } from '../smoke/stageSmoke';
import { INSIDE_SMOKE } from '../smoke/insideSmoke';
import { sootStreakCap } from './sootStreaks';
import { built } from './fxBudget.checks';

describe('the effects’ slice of the city’s line (#519)', () => {
	for (const lowPower of [false, true]) {
		const tier = lowPower ? 'low power' : 'desktop';

		it(`fits every pool's share, together, on ${tier}`, () => {
			expect(fxSpent(lowPower)).toBeLessThanOrEqual(
				lowPower ? FX_BUDGET.lowPower : FX_BUDGET.desktop
			);
			expect(fxSpare(lowPower)).toBeGreaterThanOrEqual(0);
		});

		it(`holds every pool, built as in play, to its share on ${tier}`, () => {
			for (const pool of Object.keys(FX_SHARES) as FxPool[]) {
				const n = built[pool](lowPower);
				expect(n, pool).toBeGreaterThan(0);
				expect(n, pool).toBeLessThanOrEqual(fxShare(pool, lowPower));
				expect(claimFx(pool, lowPower, n)).toBe(n);
			}
		});

		it(`burns a last-leg building out of its windows and inside at once, with its soot, on ${tier}`, () => {
			// #1710 moved the window fire onto real panes; #1709 lit the floors inside. Both fires
			// draw at once on a last leg, each from its own share, beside the soot over the windows.
			const t = lowPower ? 'lowPower' : 'desktop';
			const fire = STAGE_SMOKE.fire;
			const windowFire = 2 * fire.slots[t] * (fire.flame[t] + fire.smoke[t]);
			const insideFire = 2 * (INSIDE_SMOKE.flame[t] + INSIDE_SMOKE.fireSmoke[t]);
			const soot = 2 * sootStreakCap(lowPower);
			expect(windowFire).toBeGreaterThan(0);
			expect(insideFire).toBeGreaterThan(0);
			expect(claimFx('buildingStages', lowPower, windowFire)).toBe(windowFire);
			expect(claimFx('insideSmoke', lowPower, insideFire)).toBe(insideFire);
			expect(claimFx('sootStreaks', lowPower, soot)).toBe(soot);
			const shares = ['buildingStages', 'insideSmoke', 'sootStreaks'] as const;
			const all = shares.reduce((n, pool) => n + fxShare(pool, lowPower), 0);
			expect(windowFire + insideFire + soot).toBeLessThanOrEqual(all);
			expect(fxSpent(lowPower)).toBeLessThanOrEqual(FX_BUDGET[t]);
		});
	}

	it('refuses a pool grown past its share', () => {
		expect(() => claimFx('carFires', false, fxShare('carFires', false) + 2)).toThrow(
			/past its share/
		);
	});

	// The whole line at its worst: the heaviest city, the glass at its cap, the
	// lobbies at theirs and every effect pool full, all in one frame.
	it('keeps the full stacked worst case under both lines', () => {
		const desktop = cityLine(false);
		const low = cityLine(true);
		expect(desktop.line).toBe(LINE.desktop);
		expect(low.line).toBe(LINE.lowPower);
		expect(desktop.total).toBeLessThan(450_000);
		expect(low.total).toBeLessThan(300_000);
		expect(desktop.parts).toEqual({ city: 436_175, glass: 8_988, lobbies: 2_000, effects: 2_828 });
		expect(low.parts).toEqual({ city: 232_561, glass: 5_134, lobbies: 4_000, effects: 1_138 });
	});
});
