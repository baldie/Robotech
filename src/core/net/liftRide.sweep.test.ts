// The slower cases of liftRide.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { createWorld } from '../players/world';
import type { Run } from '../run';
import { city, rules, ROOF, ground, inCar, walk, USE, session } from './liftRide.checks';

describe("the lift's ride is the step's (#2430)", () => {
	it("is started by nothing but a press on another floor's button, in a car, with lifts on", () => {
		const rises = (run: Run, first: typeof USE, r = rules) => {
			const s = session(createWorld(run, 'ada'), r);
			s.step({ ada: first });
			for (let i = 0; i < 90; i++) s.step({ ada: {} });
			return s.at('ada').foot!.position.y > ground.y + 1;
		};
		expect(rises(inCar(ROOF), USE)).toBe(true);
		expect(rises(inCar(ROOF), walk())).toBe(false);
		expect(rises(inCar(0), USE)).toBe(false);
		const away = inCar(ROOF);
		const turned = { ...away.foot!, yaw: away.foot!.yaw + Math.PI };
		expect(rises({ ...away, foot: turned, footBefore: turned }, USE)).toBe(false);
		const off = city('&elevators=off');
		expect(rises(inCar(ROOF, off), USE, off)).toBe(false);
	});
});
