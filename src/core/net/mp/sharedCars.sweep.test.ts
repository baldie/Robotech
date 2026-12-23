// The slower cases of sharedCars.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { apart, carIn } from './carPages.checks';
import { createMpClient } from './client';
import type { RoomDown, RoomUp } from './messages';
import { createSimTransport } from './sim';
import { pages } from './sharedCars.checks';

describe('a car one player drives, on the other page (#2489)', () => {
	it('and the same with the players swapped: the other gets in where it was left, and drives', () => {
		const s = pages.session();
		pages.driveAndLeave(s, s.a, s.b, 1);
		s.a.hands = (r) => ({ use: !!r.drive });
		s.b.hands = pages.board(s.id);
		for (let i = 0; i < 900 && !s.b.run.drive; i++) s.run(1);
		s.run(12);
		expect(s.b.run.drive?.id).toBe(s.id);
		expect(s.a.run.drive ?? null).toBeNull();
		const { start, worst, copies, stopped } = pages.driveAndLeave(s, s.b, s.a, 0);
		expect(apart(start, stopped)).toBeGreaterThan(3);
		expect(copies).toBe(1);
		expect(worst).toBeLessThan(0.6);
		s.b.hands = (r) => ({ use: !!r.drive });
		s.run(60);
		expect(s.b.run.drive ?? null).toBeNull();
		expect(apart(carIn(s.a.run, s.id), carIn(s.b.run, s.id))).toBeLessThan(0.002);
		expect(apart(s.drawn(0)[0], carIn(s.b.run, s.id))).toBeLessThan(0.002);
	});

	it('stays where it was, driverless, when its driver leaves; and a late joiner sees it there', () => {
		const s = pages.session();
		const { stopped } = pages.driveAndLeave(s, s.a, s.b, 1);
		s.h.clients[0]!.close();
		s.a.hands = () => ({});
		const pipe = createSimTransport<RoomUp, RoomDown>(s.h.clock, { seed: 77 });
		const { room } = s.h;
		pipe.server.onMessage((m) => {
			for (const o of room.receive(99, m)) if (o.to === 99) pipe.server.send(o.message);
		});
		const late = createMpClient(pipe.client, { name: 'Late' });
		const page = new pages.Page([]);
		const snaps = room.tick.bind(room);
		(room as { tick: typeof snaps }).tick = () => {
			const t = snaps();
			for (const o of t.out) if (o.to === 99) pipe.server.send(o.message);
			return t;
		};
		s.run(60);
		page.step(late, 0);
		for (const run of [s.b.run, page.run]) {
			const car = carIn(run, s.id);
			expect(apart(car, stopped)).toBeLessThan(0.05);
			expect(car!.drivenBy).toBeUndefined();
		}
	});

	it('comes to the same place on both pages over a pipe that drops and reorders', () => {
		const s = pages.session({ delay: 80, jitter: 40, drop: 0.2, reorder: true });
		pages.driveAndLeave(s, s.a, s.b, 1);
		s.a.hands = (r) => ({ use: !!r.drive });
		s.run(150);
		expect(s.a.run.drive ?? null).toBeNull();
		expect(apart(carIn(s.a.run, s.id), carIn(s.b.run, s.id))).toBeLessThan(0.002);
	});
});
