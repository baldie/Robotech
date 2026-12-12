import { describe, expect, it } from 'vitest';
import { macrossCity } from './levels';
import { CITY } from './layout';
import { battleTilt, easeTilt, pickSkyBattle, SKY_BATTLE, SKYLINE_TOP } from './skyBattle';
import { eyesOf, sightReport } from './skyBattle.checks';

describe('the battle seen from the city (#1013)', () => {
	it('is raised unless the link asks for the old placement', () => {
		expect(pickSkyBattle('')).toBe('high');
		expect(pickSkyBattle('?skybattle=low')).toBe('low');
		expect(pickSkyBattle('?skybattle=LOW')).toBe('low');
		expect(pickSkyBattle('?skybattle=what')).toBe('high');
	});

	it('aims above the tallest roof any city may have, under the girders', () => {
		expect(SKY_BATTLE.aimY).toBeGreaterThan(SKYLINE_TOP + 40);
		expect(SKY_BATTLE.aimY).toBeLessThan(CITY.ceiling - CITY.girderDepth - 60);
	});

	it('tilts up from the street, more the nearer the glass, within its clamp', () => {
		const far = battleTilt({ x: CITY.x0 + 100, y: 2 });
		const mid = battleTilt({ x: 0, y: 2 });
		const near = battleTilt({ x: CITY.x1 - 300, y: 2 });
		expect(far).toBeGreaterThan(0);
		expect(mid).toBeGreaterThan(far);
		expect(near).toBeGreaterThan(mid);
		expect(battleTilt({ x: CITY.x1 - 1, y: 2 })).toBe(SKY_BATTLE.max);
		// From up under the ceiling, the arrival's way in, it dips a little.
		const arrival = battleTilt({ x: CITY.x0 + 10, y: 400 });
		expect(arrival).toBeLessThan(0);
		expect(arrival).toBeGreaterThanOrEqual(SKY_BATTLE.min);
	});

	it('takes the first frame at once and eases after', () => {
		expect(easeTilt(null, 0.3, 0)).toBe(0.3);
		const step = easeTilt(0, 0.3, 1 / 60);
		expect(step).toBeGreaterThan(0);
		expect(step).toBeLessThan(0.05);
		expect(easeTilt(0, 0.3, 10)).toBeCloseTo(0.3, 6);
		expect(easeTilt(0.2, 0.3, 0)).toBe(0.2);
	});

	// The category, not the one shot: every viewpoint against the real roofs of a seeded sample.
	for (const seed of [7, 1234]) {
		it(`shows more of itself than before from every viewpoint, city ${seed}`, () => {
			const city = macrossCity(seed);
			const r = sightReport(city, eyesOf(city));
			expect(r.worse).toEqual([]);
			// On the horizon, the street saw none of it; raised, a good share clears the roofs.
			expect(r.low['on foot']).toBeLessThan(0.05);
			for (const what of ['on foot', 'battloid', 'guardian', 'fighter', 'footbridge'])
				expect(r.high[what], what).toBeGreaterThan(0.25);
			for (const what of Object.keys(r.low))
				expect(r.high[what]!, what).toBeGreaterThanOrEqual(r.low[what]!);
		});
	}
});
