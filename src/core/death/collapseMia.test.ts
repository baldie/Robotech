/**
 * MIA in a collapsing building (#1518, David: "when the building you're in
 * comes down, show it from outside coming down and the MIA"). The death is
 * core's, as before; it now names the building, and the MIA screen waits on
 * the sim clock while the camera watches it come down from outside.
 */
import { describe, expect, it } from 'vitest';
import {
	canRetry,
	COLLAPSE_SHOT,
	collapseShotOf,
	createDeath,
	DEATH,
	hullStruck,
	MIA_TIMELINE,
	miaFxClock,
	miaPhase,
	msIntoMia,
	msSinceMia,
	pilotKilled
} from './death';

const at = { x: 10, y: 1, z: 20 };
const hold = COLLAPSE_SHOT.holdMs;

describe('the MIA screen after a collapse (#1518)', () => {
	it('holds a 3 to 4 s shot (a pacing guess)', () => {
		expect(hold).toBeGreaterThanOrEqual(3000);
		expect(hold).toBeLessThanOrEqual(4000);
	});

	it('comes after the shot: nothing of the MIA screen while the camera watches it fall', () => {
		const d = pilotKilled(createDeath(), 1000, at, null, 7);
		for (const ms of [0, 1, hold / 2, hold - 1]) {
			expect(collapseShotOf(d, 1000 + ms, true)).toBe(7);
			expect(msIntoMia(d, 1000 + ms, true)).toBeNull();
			expect(miaPhase(msIntoMia(d, 1000 + ms, true))).toBeNull();
			expect(canRetry(d, 1000 + ms, DEATH, true)).toBe(false);
		}
		// Then the MIA screen as it shows today, from its own start.
		expect(collapseShotOf(d, 1000 + hold, true)).toBeNull();
		expect(msIntoMia(d, 1000 + hold, true)).toBe(0);
		expect(miaPhase(msIntoMia(d, 1000 + hold, true))).toBe('slow');
		expect(miaPhase(msIntoMia(d, 1000 + hold + MIA_TIMELINE.stampMs, true))).toBe('stamped');
		expect(canRetry(d, 1000 + hold + DEATH.promptMs - 1, DEATH, true)).toBe(false);
		expect(canRetry(d, 1000 + hold + DEATH.promptMs, DEATH, true)).toBe(true);
		// The world runs on through the shot (the dust, the sinking) and freezes with the MIA screen.
		expect(miaFxClock(d, 1000 + hold / 2, MIA_TIMELINE, true)).toBe(1000 + hold / 2);
		expect(miaFxClock(d, 1e6, MIA_TIMELINE, true)).toBeCloseTo(
			1000 + hold + MIA_TIMELINE.slowMs * MIA_TIMELINE.slowScale,
			9
		);
	});

	it('plays no shot where the world plays no cut scenes (#1599): straight to MIA', () => {
		const d = pilotKilled(createDeath(), 1000, at, null, 7);
		expect(collapseShotOf(d, 1000, false)).toBeNull();
		expect(msIntoMia(d, 1000, false)).toBe(0);
		expect(canRetry(d, 1000 + DEATH.promptMs, DEATH, false)).toBe(true);
	});

	it('any other death goes straight to MIA, as today', () => {
		const shot = pilotKilled(createDeath(), 1000, at, { x: 0, y: 0, z: 0 });
		let hull = createDeath();
		for (let k = 0; k < DEATH.hullHits; k++) hull = hullStruck(hull, 1000 + k * 1000, at, DEATH);
		for (const d of [shot, hull]) {
			expect(d.mia!.building).toBeUndefined();
			const t = d.mia!.atMs;
			expect(collapseShotOf(d, t, true)).toBeNull();
			for (const ms of [0, 100, 5000])
				expect(msIntoMia(d, t + ms, true)).toBe(msSinceMia(d, t + ms));
			expect(canRetry(d, t + DEATH.promptMs, DEATH, true)).toBe(true);
			expect(miaFxClock(d, 1e6, MIA_TIMELINE, true)).toBeCloseTo(
				t + MIA_TIMELINE.slowMs * MIA_TIMELINE.slowScale,
				9
			);
		}
		expect(msIntoMia(createDeath(), 5, true)).toBeNull();
	});
});
