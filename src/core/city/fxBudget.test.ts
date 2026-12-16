import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { createCarFires } from '../smoke/carFire';
import { COLUMN_CAP, evacuationSmoke, FIRE_CAP } from '../smoke/column';
import { dressCity } from './dressing';
import { evacuate, SMOKE_RANGE } from './evacuation';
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
import { macrossCity } from './levels';
import { TreeFires } from './treeFire';
import { ruinCede, ruinSmokeCapacity } from '../smoke/ruinSmoke';
import { HOLE_CAP, HOLE_CAP_LOW_POWER } from '../gun/holes';
import { lootBeamTriangles } from '../onfoot/loot';
import { WRECK_SCORCH_CAP, WRECK_SCORCH_CAP_LOW_POWER } from '../combat/wreckScorch';
import { CRACK_CAP, CRACK_CAP_LOW_POWER } from '../guardian/hopCracks';
import { ceilingDustCapacity } from '../onfoot/ceilingDust';
import { createCarExhaust } from '../smoke/carExhaust';
import { createCarSmoke } from '../smoke/carSmoke';
import { stageSmokeCapacity } from '../smoke/stageSmoke';
import { insideSmokeCapacity } from '../smoke/insideSmoke';
import { sootStreakCap } from './sootStreaks';

/** Each pool as it is built in play, its most triangles at once: two a puff. */
const built: Record<FxPool, (lowPower: boolean) => number> = {
	evacuationSmoke: (lowPower) => {
		// The most columns an evacuation lays, every one at its cap.
		const tier = lowPower ? 'lowPower' : 'desktop';
		return 2 * SMOKE_RANGE[tier][1] * (COLUMN_CAP[tier] + FIRE_CAP[tier]);
	},
	carFires: (lowPower) => 2 * createCarFires({ lowPower, rnd: seeded(1) }).capacity,
	treeFires: (lowPower) => 2 * new TreeFires(lowPower, seeded(1)).capacity,
	bulletHoles: (lowPower) => 2 * (lowPower ? HOLE_CAP_LOW_POWER : HOLE_CAP),
	// What the slice holds of the ruins' pool: the rest is ceded broken glass (#454).
	buildingRuins: (lowPower) => 2 * (ruinSmokeCapacity(lowPower) - ruinCede(lowPower)),
	lootBeams: () => lootBeamTriangles(),
	wreckScorch: (lowPower) => 2 * (lowPower ? WRECK_SCORCH_CAP_LOW_POWER : WRECK_SCORCH_CAP),
	hopCracks: (lowPower) => 2 * (lowPower ? CRACK_CAP_LOW_POWER : CRACK_CAP),
	ceilingDust: (lowPower) => 2 * ceilingDustCapacity(lowPower),
	buildingStages: (lowPower) => 2 * stageSmokeCapacity(lowPower),
	insideSmoke: (lowPower) => 2 * insideSmokeCapacity(lowPower),
	sootStreaks: (lowPower) => 2 * sootStreakCap(lowPower),
	carExhaust: (lowPower) => 2 * createCarExhaust({ lowPower, rnd: seeded(1) }).capacity,
	carSmoke: (lowPower) => 2 * createCarSmoke({ lowPower, rnd: seeded(1) }).capacity
};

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
	}

	it('counts a real evacuation’s pool inside its share', () => {
		for (const lowPower of [false, true]) {
			const layout = macrossCity(11);
			const evac = evacuate(layout, { lowPower }, dressCity(layout, { lowPower }));
			const smoke = evacuationSmoke(evac.smokes, { lowPower, rnd: seeded(402) });
			expect(2 * smoke.system.capacity).toBeLessThanOrEqual(fxShare('evacuationSmoke', lowPower));
		}
	});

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
		expect(desktop.parts).toEqual({ city: 436_175, glass: 9_116, lobbies: 2_000, effects: 2_700 });
		expect(low.parts).toEqual({ city: 232_561, glass: 5_170, lobbies: 4_000, effects: 1_086 });
	});
});
