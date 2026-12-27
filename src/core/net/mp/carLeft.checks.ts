// A car its driver leaves with a passenger in it, or only just getting in
// (#2552, #2574): what is asked of it, for the fast tests' sample and the sweep.
import { expect, it } from 'vitest';
import type { MovedCar } from '../../drive';
import { apart, carIn, carPages, getOut, quietCity } from './carPages.checks';
import type { SimOptions } from './sim';

type Pages = ReturnType<typeof carPages>;
export type Session = ReturnType<Pages['session']>;

/** Hits the driver's car down to `health`. */
export const harm = (s: Session, health: number) => {
	s.a.hits = s.a.run.drive!.health - health;
};
/** The driver's Use, this very tick; the car as they left it. */
export const out = (s: Session) => {
	s.a.hands = getOut;
	s.run(1);
	s.a.hands = () => ({});
	expect(s.a.run.drive ?? null).toBeNull();
	return { ...carIn(s.a.run, s.id)! };
};
/** How far page `i`'s car is from how it was `left`: place (m), health, and its fuse (ms). */
export const off = (s: Session, i: 0 | 1, left: MovedCar) => {
	const car = carIn([s.a, s.b][i]!.run, s.id)!;
	return {
		place: apart(car, left),
		health: Math.abs(car.health - left.health),
		fuse: Math.abs((car.burning?.until ?? 0) - (left.burning?.until ?? 0))
	};
};
/** The worst of it on page `i` over the next `ticks`. */
export const worst = (s: Session, i: 0 | 1, left: MovedCar, ticks: number) => {
	const most = { place: 0, health: 0, fuse: 0 };
	s.run(ticks, () => {
		const now = off(s, i, left);
		for (const k of ['place', 'health', 'fuse'] as const) most[k] = Math.max(most[k], now[k]);
	});
	return most;
};
export const kept = (most: ReturnType<typeof off>) => {
	expect(most.place).toBeLessThan(0.003);
	expect(most.health).toBe(0);
	expect(most.fuse).toBe(0);
};

/**
 * The driver out before their page has heard of the passenger (#2574), `gaps`
 * ticks after the passenger's Use; and back in after each of `waits`.
 */
export function leftUnheard(
	pages: () => Pages,
	pipes: SimOptions,
	gaps: readonly number[],
	waits: readonly number[]
) {
	/** The passenger gets in as the driver pulls off; the driver is out `gap` ticks on, a hit the tick before. */
	const crossed = (gap: number) => {
		const s = pages().session(pipes, 'passenger');
		s.run(30);
		harm(s, 2);
		s.run(30);
		const board = () => {
			s.b.hands = (r) => ({ use: !r.drive });
			// Rolling, but slow enough still to get out.
			s.a.hands = (r) => ({
				foot: { gas: !!r.drive && kit.code.forwardSpeed(r.drive) < 1.3 }
			});
		};
		if (gap > 0) board();
		s.run(Math.max(0, gap - 1));
		harm(s, 1);
		s.run(1);
		board();
		const left = out(s);
		expect(left.health).toBe(1);
		s.b.hands = () => ({});
		return { s, left };
	};
	const agree = (s: Session, left: MovedCar) => {
		kept(off(s, 0, left));
		kept(off(s, 1, left));
	};

	it.each(gaps)('keeps its place, health and fuse, out %i ticks after their Use', (gap) => {
		const { s, left } = crossed(gap);
		kept(worst(s, 0, left, 90));
		agree(s, left);
	});

	it.each(gaps)('and with the driver straight back in, out %i ticks after it', (gap) => {
		for (const wait of waits) {
			const { s, left } = crossed(gap);
			kept(worst(s, 0, left, wait));
			s.a.hands = (r) => ({ use: !r.drive });
			s.run(1);
			s.a.hands = () => ({});
			expect(s.a.run.drive).toMatchObject({ seat: 'driver', health: left.health });
			kept(worst(s, 0, left, 60));
			agree(s, left);
		}
	});

	it.each(gaps)('burning, its fuse as it was, out %i ticks after it', (gap) => {
		const s = pages().session(pipes, 'passenger');
		s.run(60);
		s.b.hands = (r) => ({ use: !r.drive });
		s.run(gap);
		harm(s, 0);
		s.run(1);
		const left = out(s);
		s.b.hands = () => ({});
		expect(left.burning).toBeDefined();
		kept(worst(s, 0, left, 60));
	});
}

/**
 * A hit on the empty car on its driver's page (#2600), at every tick after
 * they got out until that page has heard of the passenger, who pressed Use
 * `gap` ticks before the driver was out: it counts on both pages.
 */
export function struckUnheard(pages: () => Pages, pipes: SimOptions, gaps: readonly number[]) {
	/** The driver out at health 2, a hit `after` ticks on; null once their page has heard of the passenger. */
	const struck = (gap: number, after: number) => {
		const s = pages().session(pipes, 'passenger');
		s.run(30);
		harm(s, 2);
		s.run(30);
		s.b.hands = (r) => ({ use: !r.drive });
		s.run(gap);
		out(s);
		s.b.hands = () => ({});
		s.run(after);
		const car = carIn(s.a.run, s.id)!;
		expect(car.health).toBe(2);
		s.a.struck = { id: s.id, health: 1 };
		s.run(1);
		return s.a.struck ? null : { s, hit: { ...car, health: 1 } };
	};

	it.each(gaps)(
		'counts on both pages, the driver out %i ticks after their Use',
		(gap) => {
			const lost: string[] = [];
			let after = 0;
			for (; after < 90; after++) {
				const now = struck(gap, after);
				if (!now) break;
				const { s, hit } = now;
				// Past the longest a passenger's word is held back (4 s).
				const most = worst(s, 0, hit, 270);
				const [a, b] = [off(s, 0, hit), off(s, 1, hit)];
				const far = Math.max(most.place, a.place, b.place);
				if (most.health || a.health || b.health || far >= 0.003)
					lost.push(`${after}: a ${most.health}/${a.health}, b ${b.health}, ${far.toFixed(3)} m`);
				expect(s.b.run.drive).toMatchObject({ seat: 'passenger' });
			}
			// The page does hear of them, and not at once: some ticks were tried.
			expect(after).toBeGreaterThan(0);
			expect(after).toBeLessThan(90);
			expect(lost).toEqual([]);
			// A run a tick: up to 18 s of them on a slow pipe.
		},
		60_000
	);
}

export const rules = quietCity();
export const kit = rules.drive!;
export const pages = carPages(rules);
// Straight back in, and burnt out: carLeft.sweep.test.ts (#2713).
/** Driven off, round a corner and stopped, both in it. */
export const parked = (pipes?: SimOptions) => {
	const s = pages.together('passenger', pipes);
	s.a.hands = pages.jaunt(s.h.ticks);
	s.run(200);
	s.a.hands = () => ({});
	return s;
};
