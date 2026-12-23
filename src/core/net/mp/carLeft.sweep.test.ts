// The driver out at every tick from the passenger's Use until their page has
// heard of them (#2574), on three pipes: carLeft.test.ts runs a sample. And the
// car they left parked (#2552), got straight back into, or burnt out.
import { beforeAll, describe, expect, it } from 'vitest';
import { harm, kept, leftUnheard, off, out, struckUnheard, worst } from './carLeft.checks';
import { carIn, carPages, quietCity, until } from './carPages.checks';

let pages: ReturnType<typeof carPages>;
beforeAll(() => {
	pages = carPages(quietCity());
}, 60_000);

const GAPS = Array.from({ length: 16 }, (_, gap) => gap);

// `struck`: gaps with ticks left before the page hears; each tries every one of them.
describe.each([
	['a steady', { delay: 40 }, [0, 2, 4]],
	['a jittery', { delay: 60, jitter: 40 }, [0, 4, 8]],
	['a lossy', { delay: 50, jitter: 30, drop: 0.2, reorder: true }, [0, 4, 8, 12]]
])(
	'the car left before its driver has heard of the passenger (#2574), on %s pipe',
	(_, pipes, struck) => {
		leftUnheard(() => pages, pipes, GAPS, [2, 7]);
		describe('and hit then, empty on their page (#2600)', () => {
			struckUnheard(() => pages, pipes, struck);
		});
	}
);

describe('the car its driver leaves with a passenger in it (#2552)', () => {
	it.each([
		[1, 9],
		[2, 14],
		[3, 4]
	])('keeps them with the driver straight back in after %i ticks, or %i', (...waits) => {
		for (const wait of waits) {
			// Driven off, round a corner and stopped, both in it.
			const s = pages.together();
			s.a.hands = pages.jaunt(s.h.ticks);
			s.run(200);
			s.a.hands = () => ({});
			harm(s, 1);
			s.run(30);
			const left = out(s);
			s.run(wait);
			s.a.hands = (r) => ({ use: !r.drive });
			s.run(1);
			s.a.hands = () => ({});
			expect(s.a.run.drive).toMatchObject({ seat: 'driver', health: 1 });
			kept(worst(s, 0, left, 60));
			kept(off(s, 1, left));
			expect(s.b.run.drive).toMatchObject({ seat: 'passenger', drivenBy: 1 });
		}
	});

	it('blows once and on time, burnt out with the passenger in it: a wreck from then on', () => {
		const s = pages.together();
		harm(s, 0);
		s.run(30);
		const { burning } = out(s);
		until(s, () => !!carIn(s.a.run, s.id)!.blown, 1200);
		// Within a step of its fuse, lit while it was driven.
		expect(Math.abs(s.a.run.clock - burning!.until)).toBeLessThan(20);
		let relit = 0;
		s.run(60, () => (relit += carIn(s.a.run, s.id)!.blown ? 0 : 1));
		expect(relit).toBe(0);
	});
});
