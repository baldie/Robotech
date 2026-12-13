import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import * as onFootCode from '../onfoot/index';
import { PILOT } from '../onfoot/pilot';
import { cabinAt } from '../world/movers';
import { platformTop, TRAM } from './levels';
import { NO_HOLDS, tramFrame } from './trams';
import {
	board,
	inCar,
	onIsland,
	rider,
	tram,
	until,
	waitForDoors,
	type Rider
} from './trams.checks';

/**
 * No jumping aboard the tram (#1137, David: "the player flies through the
 * cabin"): a jump press in a car does nothing, and a pilot in the air in a
 * moving car (a jump begun as the doors shut, a fall) is carried with it and
 * comes down on its floor, never out through its walls or roof. On the
 * island a jump is a jump. The classic ride: core/onfoot/tram.test.ts; every
 * mover's cabins: core/world/movers.test.ts.
 */

/** A rider in track 0's car, the train at its top speed. */
function aboardAtSpeed(): Rider {
	const r = rider(0, 1, 0.5);
	waitForDoors(r, 0, 1);
	board(r, 0);
	until(r, () => Math.abs(r.train(0).v) > TRAM.speed * 0.9, 120, 'up to speed');
	return r;
}

/** The pilot is inside one of track 0's cabins now. */
const inCabin = (r: Rider) => {
	const frame = tramFrame(tram, r.run.clock / 1000, r.run.tramHolds ?? NO_HOLDS);
	return cabinAt(frame, r.run.foot!.position)?.mover === 0;
};

describe('no jumping aboard the tram (#1137)', () => {
	it('holding jump at full speed leaves the pilot on the car floor: no hop, no jump event', () => {
		const r = aboardAtSpeed();
		const offset = r.run.foot!.position.x - r.train(0).x;
		r.intent = { ...onFootCode.STAND_STILL, jump: true };
		let jumped = false;
		for (let n = 0; n < (4 * 1000) / STEP_MS; n++) {
			r.step();
			jumped ||= !!r.run.foot!.jumpBuffer;
			expect(inCar(r, 0), 'on the car floor').toBe(true);
		}
		expect(jumped, 'no jump kept for later').toBe(false);
		expect(r.run.foot!.position.x - r.train(0).x).toBeCloseTo(offset, 3);
	});

	it('a pilot in the air in a moving car comes down inside it, never through it', () => {
		const r = aboardAtSpeed();
		// The top of a jump begun as the doors shut, and harder than any jump.
		for (const vy of [PILOT.jumpSpeed, 10]) {
			const p = r.run.foot!;
			const up = {
				...p,
				position: { ...p.position, y: platformTop(tram) + 0.02 },
				vy,
				grounded: false
			};
			r.run = { ...r.run, foot: up, footBefore: up };
			const offset = up.position.x - r.train(0).x;
			for (let n = 0; n < (2 * 1000) / STEP_MS; n++) {
				r.step();
				expect(inCabin(r), `inside the car at ${JSON.stringify(r.run.foot!.position)}`).toBe(true);
			}
			expect(inCar(r, 0), 'down on its floor').toBe(true);
			expect(r.run.foot!.position.x - r.train(0).x, 'never left behind').toBeCloseTo(offset, 3);
		}
	});

	it('on the island, a jump is a jump', () => {
		const r = rider(0, 1);
		expect(onIsland(r, 1)).toBe(true);
		r.intent = { ...onFootCode.STAND_STILL, jump: true };
		r.step();
		r.intent = onFootCode.STAND_STILL;
		let top = 0;
		for (let n = 0; n < 60; n++) {
			r.step();
			top = Math.max(top, r.run.foot!.position.y - platformTop(tram));
		}
		expect(top).toBeGreaterThan(0.8);
		expect(onIsland(r, 1)).toBe(true);
	});
});
