// A car one player drives, on the others' pages (#2489): two pages in one room,
// each stepping its own run of the same real city by `stepRun`, as main.ts does.
// The observer's own run holds the car where the driver has it, so it is drawn
// there, gone from where the city parked it, and left where they got out.
import { beforeAll, describe, expect, it } from 'vitest';
import { driveOffer, type RunRules } from '../../run';
import { apart, carIn, carPages, quietCity } from './carPages.checks';
import { createMpClient } from './client';
import type { RoomDown, RoomUp } from './messages';
import { createSimTransport } from './sim';

let rules: RunRules;
let kit: NonNullable<RunRules['drive']>;
let pages: ReturnType<typeof carPages>;
beforeAll(() => {
	rules = quietCity();
	kit = rules.drive!;
	pages = carPages(rules);
}, 60_000);

describe('a car one player drives, on the other page (#2489)', () => {
	it('moves, turns and stops with its driver, with none left where it was parked', () => {
		const s = pages.session();
		const { start, worst, copies, stopped } = pages.driveAndLeave(s, s.a, s.b, 1);
		// It went somewhere, round a corner, and stopped.
		expect(apart(start, stopped)).toBeGreaterThan(4);
		expect(Math.abs(stopped.heading - start.heading)).toBeGreaterThan(0.4);
		expect(Math.hypot(stopped.vx, stopped.vz)).toBeLessThan(0.5);
		expect(copies).toBe(1);
		expect(worst).toBeLessThan(0.6);
		const seen = s.drawn(1)[0]!;
		expect(apart(seen, stopped)).toBeLessThan(0.05);
		expect(seen.heading).toBeCloseTo(stopped.heading, 2);
		// Gone from its old spot in the observer's own run: off the street, and no box there.
		rules.street!.stand(s.b.run.street, s.b.run.clock);
		expect(kit.condition(s.id)).toBe('gone');
		const world = kit.code.carsWorld(rules.foot!.world, kit.cars, s.b.run.cars);
		const boxes = world.near(s.parked.x, s.parked.z, 0.5, s.parked.y + 0.6, s.parked.y + 1);
		const there = [...boxes].filter((b) => apart(b.center, s.parked) < 0.05);
		expect(there).toEqual([]);
	});

	it('is where its driver left it, on both pages, once they are out', () => {
		const s = pages.session();
		pages.driveAndLeave(s, s.a, s.b, 1);
		s.a.hands = (r) => ({ use: !!r.drive });
		s.run(30);
		expect(s.a.run.drive ?? null).toBeNull();
		const mine = carIn(s.a.run, s.id)!;
		const theirs = carIn(s.b.run, s.id);
		expect(apart(mine, theirs)).toBeLessThan(0.002);
		expect(theirs!.heading).toBeCloseTo(mine.heading, 3);
		expect(theirs!.drivenBy).toBeUndefined();
		expect(apart(s.drawn(1)[0], mine)).toBeLessThan(0.002);
		expect(s.drawn(1)).toHaveLength(1);
	});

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

	it("offers nobody its driver's seat while it is driven, the free one alone (#2490)", () => {
		const s = pages.session();
		s.run(30);
		// Standing at the driver's own door, its driver at rest in it.
		const car = carIn(s.b.run, s.id)!;
		expect(car.drivenBy).toBe(1);
		const offer = () =>
			kit.code.carOffer(kit.cars, s.b.run.cars, kit.condition, s.b.run.foot!, kit.tuning);
		expect(offer()).toMatchObject({ car: { id: s.id }, seat: 'passenger' });
		// Both seats taken: nothing.
		const full = { ...car };
		delete (full as { seatFree?: string }).seatFree;
		s.b.run = s.b.net.act(s.b.run, { kind: 'cars', cars: [full] }, rules);
		expect(driveOffer(s.b.run, rules)).toBeNull();
	});

	it('both in on one moment: the first the room hears drives, the other is out on foot', () => {
		const s = pages.session();
		// Before either has heard of the other, the second page is in the same car.
		s.b.run = s.b.net.start(
			{ from: 'chase', speed: 150, stages: [{ kind: 'drive', dying: false }] },
			rules
		);
		expect(s.b.run.drive?.id).toBe(s.id);
		s.run(60);
		const driving = [s.a, s.b].filter((p) => p.run.drive);
		expect(driving).toHaveLength(1);
		const out = driving[0] === s.a ? s.b : s.a;
		expect(out.run.foot).toBeTruthy();
		expect(carIn(out.run, s.id)?.drivenBy).toBeDefined();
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

	it('a car the driver shoves is shoved on the other page too', () => {
		const s = pages.session();
		// A second car set across the way ahead, by the driver's own run.
		const d = s.a.run.drive!;
		const other = kit.cars.find((c) => c.id !== s.id && c.cls === 'car')!;
		const ahead = 9;
		const put = {
			id: other.id,
			x: d.x + Math.sin(d.heading) * ahead,
			y: d.y,
			z: d.z + Math.cos(d.heading) * ahead,
			heading: d.heading,
			health: 3,
			dead: false
		};
		s.a.run = s.a.net.act(s.a.run, { kind: 'cars', cars: [put] }, rules);
		s.a.hands = (r, t) => (r.drive && t < 70 ? { foot: { forward: 1 } } : {});
		s.run(180);
		const mine = carIn(s.a.run, other.id);
		expect(apart(mine, put)).toBeGreaterThan(0.5);
		expect(apart(mine, carIn(s.b.run, other.id))).toBeLessThan(0.002);
	});
});
