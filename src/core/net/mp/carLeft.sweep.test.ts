// The driver out at every tick from the passenger's Use until their page has
// heard of them (#2574), on three pipes: carLeft.test.ts runs a sample. And the
// car they left parked (#2552), got straight back into, or burnt out.
import { describe, expect, it } from 'vitest';
import {
	harm,
	kept,
	leftUnheard,
	off,
	out,
	pages,
	parked,
	struckUnheard,
	worst
} from './carLeft.checks';
import { carIn, getOut, until } from './carPages.checks';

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
			const s = parked();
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

describe('the car its driver leaves with a passenger in it (#2552)', () => {
	it.each([
		['a steady', { delay: 40 }],
		['a jittery', { delay: 90, jitter: 40 }]
	])('keeps a hit from the tick before it was left, on both pages, on %s pipe', (_, pipes) => {
		const s = parked(pipes);
		harm(s, 2);
		s.run(1);
		harm(s, 1);
		s.run(1);
		const left = out(s);
		expect(left.health).toBe(1);
		kept(worst(s, 0, left, 90));
		kept(off(s, 1, left));
	});

	it('burns on by the same fuse, the driver out and back in', () => {
		const s = parked();
		harm(s, 0);
		s.run(30);
		expect(s.a.run.drive!.burning).toBeDefined();
		const theirs = s.b.run.drive!.burning!;
		expect(theirs).toBeDefined();
		const left = out(s);
		kept(worst(s, 0, left, 5));
		s.a.hands = (r) => ({ use: !r.drive });
		s.run(1);
		s.a.hands = () => ({});
		expect(s.a.run.drive).toBeTruthy();
		kept(worst(s, 0, left, 30));
		expect(s.b.run.drive!.burning).toEqual(theirs);
	});

	it('is as the driver left it when the passenger gets out in the same moment', () => {
		const s = parked();
		harm(s, 2);
		s.run(30);
		harm(s, 1);
		s.run(1);
		s.b.hands = getOut;
		const left = out(s);
		s.run(5);
		expect(s.b.run.drive ?? null).toBeNull();
		s.b.hands = () => ({});
		kept(worst(s, 0, left, 90));
		kept(off(s, 1, left));
	});
});
