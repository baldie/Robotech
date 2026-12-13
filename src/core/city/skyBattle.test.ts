import { describe, expect, it } from 'vitest';
import { macrossCity } from './levels';
import { CITY } from './layout';
import {
	battleTilt,
	easeTilt,
	heldTilt,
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

/** The camera's own vertical jitter (#1234): a step's bob, a Battloid's stride, a shake. */
const JITTER = [-0.15, -0.08, -0.03, 0.03, 0.08, 0.15];

/** How many times the battle re-seats along `path`, holding from its first eye. */
function reseats(sky: ReturnType<typeof skylineOf>, path: { x: number; y: number; z: number }[]) {
	let held = heldTilt(sky, path[0]!, null),
		moves = 0;
	for (const eye of path.slice(1)) {
		const next = heldTilt(sky, eye, held);
		if (next.tilt !== held.tilt) moves++;
		held = next;
	}
	return moves;
}

describe('the battle seen from the city sits at infinity (#1234)', () => {
	it('takes the best tilt at once on a cut', () => {
		for (const eye of eyesOf(city))
			expect(heldTilt(sky, eye, null).tilt).toBe(battleTilt(sky, eye));
	});

	it('never moves for the camera bob or a shake, from any viewpoint', () => {
		for (const eye of eyesOf(city)) {
			const held = heldTilt(sky, eye, null);
			for (const dy of JITTER)
				expect(heldTilt(sky, { ...eye, y: eye.y + dy }, held).tilt, `${eye.what} ${dy}`).toBe(
					held.tilt
				);
		}
	});

	it('holds still while bobbing in place, on foot and in a Battloid', () => {
		for (const y of [1.7, 6]) {
			const path = Array.from({ length: 240 }, (_, i) => ({
				x: 0,
				y: y + 0.15 * Math.abs(Math.sin(i * 0.4)) + 0.03 * Math.sin(i * 3.1),
				z: lane
			}));
			expect(reseats(sky, path)).toBe(0);
		}
	});

	it('climbs and walks without following the eye, re-seating only now and then', () => {
		// Today's per-frame best tilt changed on every few metres of a walk and
		// every few metres of a climb, each change a glide up or down on screen.
		const walk = Array.from({ length: 1200 }, (_, i) => ({ x: -600 + i, y: 1.7, z: lane }));
		const climb = Array.from({ length: 800 }, (_, i) => ({ x: 0, y: 1.7 + i * 0.3, z: lane }));
		const followed = (path: typeof walk) =>
			path.filter((e, i) => i > 0 && battleTilt(sky, e) !== battleTilt(sky, path[i - 1]!)).length;
		for (const path of [walk, climb]) {
			expect(reseats(sky, path)).toBeLessThan(followed(path) / 3);
			expect(reseats(sky, path)).toBeLessThanOrEqual(8);
		}
	});

	it('re-seats where the roofs would hide the battle it held', () => {
		const eye = { x: 0, y: 2, z: lane };
		const level = { tilt: 0, y: eye.y };
		expect(heldTilt(sky, eye, level).tilt).toBe(battleTilt(sky, eye));
		expect(heldTilt(sky, eye, level).tilt).toBeGreaterThan(4 * (Math.PI / 180));
	});
});
