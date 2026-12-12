import { describe, expect, it } from 'vitest';
import { macrossCity } from './levels';
import { CITY } from './layout';
import {
	battleTilt,
	easeTilt,
	pickSkyBattle,
	SKY_BATTLE,
	skylineAngle,
	skylineOf
} from './skyBattle';
import { eyesOf, sightReport } from './skyBattle.checks';

const city = macrossCity(7);
const sky = skylineOf(city);
const boulevard = city.streets.find((s) => s.median > 0)!;
const lane = boulevard.at + boulevard.median / 2 + (boulevard.width - boulevard.median) / 4;

describe('the battle seen from the city (#1013)', () => {
	it('is raised unless the link asks for the old placement', () => {
		expect(pickSkyBattle('')).toBe('high');
		expect(pickSkyBattle('?skybattle=low')).toBe('low');
		expect(pickSkyBattle('?skybattle=LOW')).toBe('low');
		expect(pickSkyBattle('?skybattle=what')).toBe('high');
	});

	it('climbs over the roofs from the street, within its clamp', () => {
		const eye = { x: 0, y: 2, z: lane };
		expect(skylineAngle(sky, eye)).toBeGreaterThan(0);
		const tilt = battleTilt(sky, eye);
		expect(tilt).toBeGreaterThan(4 * (Math.PI / 180));
		expect(tilt).toBeLessThanOrEqual(SKY_BATTLE.max);
	});

	it('stays level where nothing stands between the eye and the glass', () => {
		expect(skylineAngle(sky, { x: CITY.x1 - 60, y: 2, z: 0 })).toBe(-Infinity);
		expect(battleTilt(sky, { x: CITY.x1 - 60, y: 120, z: 0 })).toBe(0);
		// Facing nothing but a side wall: nothing to clear.
		expect(battleTilt(sky, { x: CITY.x1 + 50, y: 2, z: 0 })).toBe(0);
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
			const layout = seed === 7 ? city : macrossCity(seed);
			const r = sightReport(layout, eyesOf(layout));
			expect(r.worse).toEqual([]);
			expect(r.needless).toEqual([]);
			// The `city-window` kind of view, open to the glass: level, as it was.
			const sky = skylineOf(layout);
			for (const eye of eyesOf(layout).filter((e) => e.what === 'near the glass'))
				expect(battleTilt(sky, eye), `${eye.x} ${eye.y} ${eye.z}`).toBeLessThan(
					2 * (Math.PI / 180)
				);
			// On the horizon, the street saw none of it; raised, a good share clears the roofs.
			expect(r.low['on foot']).toBeLessThan(0.05);
			for (const what of ['on foot', 'battloid', 'guardian', 'fighter', 'footbridge'])
				expect(r.high[what], what).toBeGreaterThan(0.25);
			for (const what of Object.keys(r.low))
				expect(r.high[what]!, what).toBeGreaterThanOrEqual(r.low[what]! - 0.02);
		});
	}
});
