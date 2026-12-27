// What passengers.test.ts and passengers.sweep.test.ts share (#2713).
import { expect } from 'vitest';
import { apart, carPages, quietCity } from './carPages.checks';
import { seatedRemotes } from './cars';

export const rules = quietCity();
export const kit = rules.drive!;
export const pages = carPages(rules);

export type Session = ReturnType<ReturnType<typeof carPages>['session']>;
export const pair = (s: Session) => [s.a, s.b] as const;

/** The other player as page `i` draws them, sat where the car is drawn. */
export function other(s: Session, i: 0 | 1) {
	const page = pair(s)[i];
	const d = page.run.drive;
	const own = d ? { id: d.id, position: d, facing: d.heading } : null;
	return seatedRemotes(s.h.clients[i]!.remotes(s.h.clock.now), own, kit.cars)[0]!.pose;
}

/** Who sits where in the car, as page `i` has it: itself by its run, the other by what it draws. */
export function seats(s: Session, i: 0 | 1) {
	const out: { driver?: number; passenger?: number } = {};
	const mine = pair(s)[i].run.drive;
	if (mine?.id === s.id) out[mine.seat] = i + 1;
	const theirs = other(s, i).car;
	if (theirs) out[theirs.seat] = 2 - i;
	return out;
}
export const agreed = (s: Session, want: ReturnType<typeof seats>) => {
	expect(seats(s, 0)).toEqual(want);
	expect(seats(s, 1)).toEqual(want);
};

/** The driver drives off, round a corner and stops, the passenger's hands all over the stick. */
export function rideAlong(s: Session, driver: 0 | 1) {
	const at = pair(s)[driver];
	const rider = pair(s)[1 - driver]!;
	at.hands = pages.jaunt(s.h.ticks);
	rider.hands = () => ({ foot: { forward: -1, right: -1, sprint: true, gas: true } });
	const from = { ...at.run.drive! };
	const trail: { x: number; z: number }[] = [];
	let was = { ...rider.run.drive! };
	let off = 0;
	let jump = 0;
	let seatGap = 0;
	s.run(200, () => {
		trail.push({ x: at.run.drive!.x, z: at.run.drive!.z });
		const now = rider.run.drive!;
		off = Math.max(off, Math.min(...trail.slice(-24).map((p) => apart(p, now))));
		jump = Math.max(jump, apart(was, now));
		was = { ...now };
		// Each page draws the other in the very car it draws, not where their own page has it.
		for (const i of [0, 1] as const)
			seatGap = Math.max(seatGap, apart(other(s, i), pair(s)[i].run.drive!));
	});
	const stopped = at.run.drive!;
	const ridden = rider.run.drive!;
	expect(apart(from, stopped)).toBeGreaterThan(3);
	expect(Math.abs(stopped.heading - from.heading)).toBeGreaterThan(0.3);
	// On the driver's own path all the way, smoothly: never a snapshot's jump (3 ticks' worth).
	expect(off).toBeLessThan(0.6);
	expect(jump).toBeLessThan(0.45);
	expect(seatGap).toBeLessThan(1e-6);
	expect(apart(ridden, stopped)).toBeLessThan(0.05);
	expect(ridden.heading).toBeCloseTo(stopped.heading, 2);
	// The one sat in it goes where it goes.
	expect(apart(rider.run.foot!.position, ridden)).toBeLessThan(1e-6);
}
