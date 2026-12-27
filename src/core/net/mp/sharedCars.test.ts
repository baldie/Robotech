// A car one player drives, on the others' pages (#2489): two pages in one room,
// each stepping its own run of the same real city by `stepRun`, as main.ts does.
// The observer's own run holds the car where the driver has it, so it is drawn
// there, gone from where the city parked it, and left where they got out.
import { describe, expect, it } from 'vitest';
import { driveOffer } from '../../run';
import { apart, carIn } from './carPages.checks';
import { rules, kit, pages } from './sharedCars.checks';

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
		s.a.hands = (r, t) => (r.drive && t < 70 ? { foot: { gas: true } } : {});
		// Long enough for both to have rolled to rest.
		s.run(420);
		const mine = carIn(s.a.run, other.id);
		expect(apart(mine, put)).toBeGreaterThan(0.5);
		expect(apart(mine, carIn(s.b.run, other.id))).toBeLessThan(0.002);
	});
});
