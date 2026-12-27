// The slower cases of passengers.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { apart, carIn, getOut, until } from './carPages.checks';
import { pages, agreed, rideAlong } from './passengers.checks';

describe('a second player in the car (#2490)', () => {
	it('and the same with the players swapped', () => {
		const s = pages.together();
		rideAlong(s, 0);
		// Both out, then each in by the other's door.
		s.a.hands = s.b.hands = getOut;
		until(s, () => !s.a.run.drive && !s.b.run.drive, 60);
		s.a.hands = s.b.hands = () => ({});
		s.run(30);
		agreed(s, {});
		expect(apart(carIn(s.a.run, s.id), carIn(s.b.run, s.id))).toBeLessThan(0.002);
		s.b.hands = pages.board(s.id, 'driver');
		until(s, () => !!s.b.run.drive);
		s.b.hands = () => ({});
		s.run(30);
		s.a.hands = pages.board(s.id, 'passenger');
		until(s, () => !!s.a.run.drive);
		s.a.hands = () => ({});
		s.run(30);
		agreed(s, { driver: 2, passenger: 1 });
		rideAlong(s, 1);
		s.a.hands = getOut;
		until(s, () => !s.a.run.drive, 60);
		s.a.hands = () => ({});
		s.run(30);
		agreed(s, { driver: 2 });
	});

	it('stays when the driver gets out, the car where it stopped on both pages; and another may drive', () => {
		const s = pages.together();
		rideAlong(s, 0);
		s.b.hands = () => ({ foot: { forward: 1, gas: true } });
		s.a.hands = getOut;
		until(s, () => !s.a.run.drive, 60);
		const left = { ...carIn(s.a.run, s.id)! };
		s.a.hands = () => ({});
		s.run(60);
		agreed(s, { passenger: 2 });
		// Nobody at the wheel: the passenger's stick and button move nothing.
		expect(s.b.run.drive!.drivenBy).toBeUndefined();
		expect(apart(s.b.run.drive!, left)).toBeLessThan(0.05);
		expect(apart(carIn(s.a.run, s.id), s.b.run.drive!)).toBeLessThan(0.002);
		s.b.hands = () => ({});
		s.a.hands = pages.board(s.id, 'driver');
		until(s, () => !!s.a.run.drive);
		s.a.hands = () => ({});
		s.run(30);
		agreed(s, { driver: 1, passenger: 2 });
		rideAlong(s, 0);
	});

	it('rides as well over a pipe that drops and reorders', () => {
		const s = pages.session({ delay: 80, jitter: 40, drop: 0.2, reorder: true }, 'passenger');
		s.run(60);
		s.b.hands = (r) => ({ use: !r.drive });
		until(s, () => !!s.b.run.drive, 60);
		s.b.hands = () => ({});
		s.a.hands = pages.jaunt(s.h.ticks);
		s.run(300);
		agreed(s, { driver: 1, passenger: 2 });
		expect(apart(s.a.run.drive!, s.b.run.drive!)).toBeLessThan(0.05);
	});
});
