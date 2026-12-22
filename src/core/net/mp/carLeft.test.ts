// The driver out of a car with a passenger still in it (#2552): it stays as
// they left it on every page. Two pages in one room, each stepping its own run
// of the same real city, as main.ts does.
import { beforeAll, describe, expect, it } from 'vitest';
import type { RunRules } from '../../run';
import { createRoomCars } from './cars';
import type { CarRide, Pose } from './messages';
import type { SimOptions } from './sim';
import { harm, kept, leftUnheard, off, out, struckUnheard, worst } from './carLeft.checks';
import { carIn, carPages, getOut, quietCity, until } from './carPages.checks';

let kit: NonNullable<RunRules['drive']>;
let pages: ReturnType<typeof carPages>;
beforeAll(() => {
	const rules = quietCity();
	kit = rules.drive!;
	pages = carPages(rules);
}, 60_000);

describe('the car its driver leaves with a passenger in it (#2552)', () => {
	/** Driven off, round a corner and stopped, both in it. */
	const parked = (pipes?: SimOptions) => {
		const s = pages.together('passenger', pipes);
		s.a.hands = pages.jaunt(s.h.ticks);
		s.run(200);
		s.a.hands = () => ({});
		return s;
	};
	it("keeps its place and health on the driver's page, every tick", () => {
		const s = parked();
		harm(s, 1);
		s.run(30);
		kept(worst(s, 0, out(s), 150));
		kept(off(s, 1, carIn(s.a.run, s.id)!));
	});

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

	it('stands where it was left still rolling, the passenger carried up to there and no further', () => {
		const s = pages.together();
		s.a.hands = (r) =>
			r.drive && kit.code.forwardSpeed(r.drive) < 1.2 ? { foot: { forward: 1 } } : {};
		until(s, () => kit.code.forwardSpeed(s.a.run.drive!) > 1);
		s.run(12);
		const left = out(s);
		const gaps: number[] = [];
		let most = 0;
		s.run(90, () => {
			most = Math.max(most, off(s, 0, left).place);
			gaps.push(off(s, 1, left).place);
		});
		expect(most).toBeLessThan(0.003);
		expect(gaps.at(-1)).toBeLessThan(0.003);
		// Always nearer, by a step of a slow roll at most: never past it, never a jump.
		for (let i = 1; i < gaps.length; i++) {
			expect(gaps[i]!).toBeLessThan(gaps[i - 1]! + 0.003);
			expect(gaps[i - 1]! - gaps[i]!).toBeLessThan(0.08);
		}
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

	// Every tick, on more pipes: carLeft.sweep.test.ts.
	describe('before its driver has heard of the passenger (#2574), on a steady pipe', () => {
		leftUnheard(() => pages, { delay: 40 }, [0, 3], [7]);
	});
	describe('and on one that loses the word of how it was left', () => {
		leftUnheard(() => pages, { delay: 50, jitter: 30, drop: 0.2, reorder: true }, [9], [7]);
	});
	describe("and hit then, empty on its driver's page (#2600)", () => {
		struckUnheard(() => pages, { delay: 40 }, [0, 3]);
	});

	const ride = (seat: CarRide['seat'], health: number): CarRide => ({
		key: 7,
		seat,
		pitch: 0,
		roll: 0,
		lift: 0,
		health,
		dead: false,
		blown: false
	});
	const pose = (tick: number, x: number, car?: CarRide): Pose => ({
		tick,
		body: 'pilot',
		form: 'fighter',
		progress: 0,
		stand: 0,
		park: 0,
		x,
		y: 0,
		z: 0,
		qx: 0,
		qy: 0,
		qz: 0,
		qw: 1,
		...(car ? { car } : {})
	});
	/** The empty car as seat 1 left it, all told; then seat 2 in beside nobody, changing nothing. */
	const boarded = () => {
		const cars = createRoomCars();
		for (const seat of [1, 2, 3]) cars.join(seat);
		cars.pose(1, pose(1, 10, ride('driver', 2)));
		cars.pose(1, pose(2, 12));
		const [{ rev } = { rev: -1 }] = cars.down(3);
		for (const seat of [1, 2]) cars.down(seat);
		cars.pose(2, pose(3, 10, ride('passenger', 2)));
		const place = { x: 10, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, lift: 0 };
		return { cars, hit: { key: 7, ...place, health: 1, dead: false, blown: false, rev } };
	};

	it.each([1, 3])(
		'takes a hit from seat %i, who had not heard of its passenger (#2600)',
		(seat) => {
			const { cars, hit } = boarded();
			cars.up(seat, [hit]);
			for (const to of [1, 2, 3]) expect(cars.down(to)).toMatchObject([{ health: 1, by: seat }]);
			// The passenger's older word undoes nothing; the same hit said again is no other.
			cars.pose(2, pose(4, 10, ride('passenger', 2)));
			cars.up(seat, [hit]);
			cars.pose(2, pose(5, 10));
			expect(cars.down(3)).toMatchObject([{ health: 1 }]);
		}
	);

	it.each([1, 3])("not over what its passenger's page did to it since, from seat %i", (seat) => {
		const { cars, hit } = boarded();
		cars.pose(2, pose(4, 10, { ...ride('passenger', 0), dead: true }));
		cars.up(seat, [hit]);
		cars.pose(2, pose(5, 10));
		expect(cars.down(3)).toMatchObject([{ health: 0, dead: true, by: 2 }]);
	});

	it("is told to everyone as its driver left it, over the passenger's older word", () => {
		const cars = createRoomCars();
		for (const seat of [1, 2, 3]) cars.join(seat);
		cars.pose(1, pose(1, 10, ride('driver', 1)));
		cars.pose(2, pose(1, 9, ride('passenger', 2)));
		cars.pose(1, pose(2, 12));
		cars.pose(2, pose(2, 9.5, ride('passenger', 2)));
		for (const seat of [1, 2, 3])
			expect(cars.down(seat)).toMatchObject([{ key: 7, x: 10, health: 1 }]);
		// The driver's page had more to say of it than its last pose sent: that is how it was left.
		const word = { key: 7, x: 10.1, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, lift: 0 };
		cars.up(1, [{ ...word, health: 0, dead: true, blown: false, rev: 1 }]);
		for (const seat of [1, 2, 3])
			expect(cars.down(seat)).toMatchObject([{ key: 7, x: 10.1, health: 0 }]);
		// Out before their page caught up: still as the driver left it.
		cars.pose(2, pose(3, 9.8));
		expect(cars.down(3)).toMatchObject([{ key: 7, x: 10.1, health: 0 }]);
		// In again and caught up, the car is theirs: what happens there counts.
		const burnt = { ...ride('passenger', 0), dead: true };
		cars.pose(2, pose(4, 10.1, burnt));
		cars.pose(2, pose(5, 10.1, { ...burnt, blown: true }));
		cars.pose(2, pose(6, 11));
		expect(cars.down(3)).toMatchObject([{ key: 7, x: 10.1, blown: true }]);
	});
});
