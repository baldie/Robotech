// The shorter stall behind rideStall.test.ts (#2675, #2713), and the driver stopping
// and getting out while the passenger's own link stalls, at three lengths of stall.
import { describe, expect, it } from 'vitest';
import { apart, carIn, getOut } from './carPages.checks';
import { DELAY, FROM, kit, pages, stallChecks, stalled } from './rideStall.checks';

describe('a passenger through a stall (#2675)', () => {
	stallChecks([1200]);

	it('while the driver stops and gets out: the car stays where they left it', () => {
		for (const ms of [1200, 1600, 2000]) {
			const s = pages.together('passenger', [DELAY, stalled(130, ms)]);
			s.a.hands = (run, tick) => {
				if (!run.drive) return {};
				if (tick - FROM < 150) return { foot: { forward: 1 } };
				return kit.code.forwardSpeed(run.drive) > 1 ? { foot: { forward: -1 } } : getOut(run);
			};
			let left: { x: number; z: number } | null = null;
			let moved = 0;
			s.run(500, () => {
				if (s.a.run.drive) return;
				const car = carIn(s.a.run, s.id)!;
				left ??= { x: car.x, z: car.z };
				moved = Math.max(moved, apart(car, left));
			});
			expect(left).not.toBeNull();
			expect(moved, `a ${ms} ms stall`).toBeLessThan(0.05);
			expect(apart(s.b.run.drive!, left!)).toBeLessThan(0.05);
		}
	}, 60_000);
});
