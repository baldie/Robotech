/**
 * The buildings' lifts ride in the step (#2430; multiplayer spec section 10,
 * phase 4a item 8), on a real city's rules, from input records alone: the use
 * press with the look on a button starts the ride, the car carries the pilot,
 * and nothing a record says about where the pilot is counts.
 */
import { describe, expect, it } from 'vitest';
import { LIFTS, rideSeconds } from '../city/lifts';
import { STEP_MS } from '../loop';
import type { FootIntent } from '../onfoot';
import { createWorld, joinWorld } from '../players/world';
import { ROOF, ground, roof, inCar, walk, USE, session } from './liftRide.checks';

describe("the lift's ride is the step's (#2430)", () => {
	it('the use press on a button rides there, the pilot stood in the car all the way', () => {
		const s = session(createWorld(inCar(ROOF), 'ada'));
		s.step({ ada: USE });
		const heights = [s.at('ada').foot!.position.y];
		// Walking, jumping and pressing on: going nowhere but up.
		const pushing = walk({ forward: 1, jump: true, use: true });
		const metres = roof.y - ground.y;
		const ticks = Math.ceil(((LIFTS.shut + rideSeconds(metres)) * 1000) / STEP_MS) + 1;
		for (let i = 0; i < ticks; i++) {
			const { x, z } = s.at('ada').foot!.position;
			s.step({ ada: i < ticks - 2 ? pushing : {} });
			const now = s.at('ada').foot!;
			expect([now.position.x, now.position.z]).toEqual([x, z]);
			heights.push(now.position.y);
		}
		// The doors shut first, then up, never back.
		expect(heights[Math.floor((LIFTS.shut * 1000) / STEP_MS) - 2]).toBe(ground.y);
		for (let i = 1; i < heights.length; i++)
			expect(heights[i]!).toBeGreaterThanOrEqual(heights[i - 1]!);
		expect(s.at('ada').foot!.position.y).toBeCloseTo(roof.y, 6);
		expect(s.at('ada').foot!.grounded).toBe(true);
		// Let go of: out of the doors onto the roof.
		const { x, z } = s.at('ada').foot!.position;
		for (let i = 0; i < 40; i++) s.step({ ada: walk({ forward: 1 }) });
		const out = s.at('ada').foot!.position;
		expect(Math.hypot(out.x - x, out.z - z)).toBeGreaterThan(0.2);
	});

	it("takes the press from the suit's radar button", () => {
		const s = session(createWorld(inCar(ROOF), 'ada'));
		for (let i = 0; i < 5; i++) s.step({ ada: USE });
		expect(s.at('ada').foot!.radar?.on ?? false).toBe(false);
		expect(s.at('ada').foot!.radar?.presses ?? 0).toBe(0);
	});

	it('a record with `warp`, `ride` or `taken` set moves no pilot', () => {
		const at = roof.stand;
		for (const forged of [
			{ warp: { x: at[0], y: roof.y, z: at[1], facing: 0 } },
			{ ride: roof.y },
			{ taken: true, ride: roof.y + 3, warp: { x: 0, y: 200, z: 0, facing: 1 } }
		]) {
			const honest = session(createWorld(inCar(ROOF), 'ada'));
			const cheat = session(createWorld(inCar(ROOF), 'ada'));
			for (let i = 0; i < 10; i++) {
				honest.step({ ada: walk() });
				cheat.step({ ada: walk(forged as Partial<FootIntent>) });
			}
			expect(cheat.at('ada').foot).toEqual(honest.at('ada').foot);
		}
	});

	it('is each player’s own: one rides, the other in the same car stays', () => {
		const both = joinWorld(createWorld(inCar(ROOF), 'ada'), 'ben', inCar(ROOF));
		const s = session(both);
		s.step({ ada: USE, ben: walk() });
		for (let i = 0; i < 120; i++) s.step({ ada: {}, ben: walk() });
		expect(s.at('ada').foot!.position.y).toBeGreaterThan(ground.y + 3);
		expect(s.at('ben').foot!.position.y).toBeCloseTo(ground.y, 6);
	});
});
