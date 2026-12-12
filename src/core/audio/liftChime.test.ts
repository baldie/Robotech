import { describe, expect, it } from 'vitest';
import type { ShutterDoor, ShutterSound } from '../city/shutters';
import { FILM_USES, PREVIOUS_FILM_USES } from './film';
import { chimeFalloff, LIFT_CHIME_NEAR, liftChimes } from './liftChime';

const door: ShutterDoor = { a: [10, 4], b: [12, 4], out: [0, 1], y0: 30, y1: 32.2 };

describe("the lift's arrival chime (#867)", () => {
	it('rings for a door that starts opening, at its middle, and never for one closing', () => {
		const sounds: ShutterSound[] = [
			{ kind: 'close', door, d: 1 },
			{ kind: 'open', door, d: 3.5 }
		];
		expect(liftChimes(sounds)).toEqual([{ d: 3.5, at: { x: 11, y: 31.1, z: 4 } }]);
		expect(liftChimes([{ kind: 'close', door, d: 1 }])).toEqual([]);
		expect(liftChimes([])).toEqual([]);
	});

	it('is heard at full level by the doors, falling off as 1/distance past them', () => {
		expect(chimeFalloff(0)).toBe(1);
		expect(chimeFalloff(LIFT_CHIME_NEAR)).toBe(1);
		expect(chimeFalloff(2 * LIFT_CHIME_NEAR)).toBeCloseTo(0.5, 9);
		expect(chimeFalloff(10 * LIFT_CHIME_NEAR)).toBeCloseTo(0.1, 9);
	});

	it("plays David's chime, and nothing with ?newsfx=off", () => {
		expect(FILM_USES.liftChime.clips).toEqual(['elevator_has_arrived']);
		expect(PREVIOUS_FILM_USES.liftChime.clips).toEqual([]);
	});
});
