// The driver stopping and getting out while the passenger's own link stalls
// (#2675), at three lengths of stall: beside rideStall.test.ts's rides (#2713).
import { beforeAll, describe, expect, it } from 'vitest';
import type { RunRules } from '../../run';
import { STEP_MS } from '../../loop';
import { apart, carIn, carPages, getOut, quietCity } from './carPages.checks';

let kit: NonNullable<RunRules['drive']>;
let pages: ReturnType<typeof carPages>;
beforeAll(() => {
	const rules = quietCity();
	kit = rules.drive!;
	pages = carPages(rules);
}, 60_000);

/** The tick `together` hands the pages back at: the drive starts then. */
const FROM = 60;
const DELAY = { delay: 40 };

describe('a passenger through a stall (#2675)', () => {
	it('while the driver stops and gets out: the car stays where they left it', () => {
		for (const ms of [1200, 1600, 2000]) {
			const s = pages.together('passenger', [
				DELAY,
				{ ...DELAY, stalls: [{ at: (FROM + 130) * STEP_MS, ms }] }
			]);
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
