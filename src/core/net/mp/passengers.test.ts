// Two players in one car (#2490): the second takes the seat the first left
// free, rides where the driver takes them, and gets out alone. Two pages in one
// room, each stepping its own run of the same real city, as main.ts does.
import { beforeAll, describe, expect, it } from 'vitest';
import {
	carFuses,
	driveOffer,
	lostWithCar,
	type Run,
	type RunRules,
	type RunStep
} from '../../run';
import { applyAct, isRunAct } from '../acts';
import { boardCar, hitCar, type Drive, type MovedCar } from '../../drive';
import { apart, carIn, carPages, quietCity, type Hands } from './carPages.checks';
import { carKey, createRoomCars, seatedRemotes } from './cars';
import type { CarRide, Pose } from './messages';

let rules: RunRules;
let kit: NonNullable<RunRules['drive']>;
let pages: ReturnType<typeof carPages>;
beforeAll(() => {
	rules = quietCity();
	kit = rules.drive!;
	pages = carPages(rules);
}, 60_000);

type Session = ReturnType<ReturnType<typeof carPages>['session']>;
const pair = (s: Session) => [s.a, s.b] as const;

/** Steps until `done`, or fails. */
function until(s: Session, done: () => boolean, most = 900) {
	for (let i = 0; i < most && !done(); i++) s.run(1);
	expect(done()).toBe(true);
}

/** The other player as page `i` draws them, sat where the car is drawn. */
function other(s: Session, i: 0 | 1) {
	const page = pair(s)[i];
	const d = page.run.drive;
	const own = d ? { id: d.id, position: d, facing: d.heading } : null;
	return seatedRemotes(s.h.clients[i]!.remotes(s.h.clock.now), own, kit.cars)[0]!.pose;
}

/** Who sits where in the car, as page `i` has it: itself by its run, the other by what it draws. */
function seats(s: Session, i: 0 | 1) {
	const out: { driver?: number; passenger?: number } = {};
	const mine = pair(s)[i].run.drive;
	if (mine?.id === s.id) out[mine.seat] = i + 1;
	const theirs = other(s, i).car;
	if (theirs) out[theirs.seat] = 2 - i;
	return out;
}
const agreed = (s: Session, want: ReturnType<typeof seats>) => {
	expect(seats(s, 0)).toEqual(want);
	expect(seats(s, 1)).toEqual(want);
};

/** The driver drives off, round a corner and stops, the passenger's hands all over the stick. */
function rideAlong(s: Session, driver: 0 | 1) {
	const at = pair(s)[driver];
	const rider = pair(s)[1 - driver]!;
	at.hands = pages.jaunt(s.h.ticks);
	rider.hands = () => ({ foot: { forward: -1, right: -1, sprint: true } });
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

const useWhen =
	(ok: (seat: string | undefined) => boolean) =>
	(r: { drive?: Drive | null }): Hands => ({ use: ok(r.drive?.seat) });
const getOut = useWhen((seat) => seat !== undefined);

/** One at the wheel, the other in beside them. */
function together(door: 'driver' | 'passenger' = 'passenger') {
	const s = pages.session(undefined, door);
	s.run(30);
	expect(driveOffer(s.b.run, rules)).toBe('in');
	s.b.hands = (r) => ({ use: !r.drive });
	until(s, () => !!s.b.run.drive, 5);
	s.b.hands = () => ({});
	s.run(30);
	return s;
}

describe('a second player in the car (#2490)', () => {
	it('takes the passenger seat, the driver still at the wheel, and rides where they drive', () => {
		const s = together();
		expect(s.b.run.drive).toMatchObject({ id: s.id, seat: 'passenger', drivenBy: 1 });
		agreed(s, { driver: 1, passenger: 2 });
		rideAlong(s, 0);
		agreed(s, { driver: 1, passenger: 2 });
	});

	it("takes the free seat from the driver's side too", () => {
		const s = together('driver');
		agreed(s, { driver: 1, passenger: 2 });
	});

	it('gets out at a stop, not before, and the driver drives on', () => {
		const s = together();
		s.a.hands = () => ({ foot: { forward: 1 } });
		s.run(60);
		s.b.hands = getOut;
		s.run(30);
		expect(s.b.run.drive).toBeTruthy();
		s.a.hands = pages.jaunt(-1000);
		until(s, () => !s.b.run.drive, 300);
		s.b.hands = () => ({});
		s.run(30);
		agreed(s, { driver: 1 });
		expect(apart(s.b.run.foot!.position, s.a.run.drive!)).toBeLessThan(3);
		// The seat is free again on the page that left it, and the car still the driver's.
		expect(carIn(s.b.run, s.id)).toMatchObject({ drivenBy: 1, seatFree: 'passenger' });
		const before = { ...s.a.run.drive! };
		s.a.hands = () => ({ foot: { forward: 1 } });
		s.run(60);
		expect(apart(before, s.a.run.drive!)).toBeGreaterThan(2);
		expect(s.b.run.drive ?? null).toBeNull();
	});

	it('and the same with the players swapped', () => {
		const s = together();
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
		const s = together();
		rideAlong(s, 0);
		s.b.hands = () => ({ foot: { forward: 1 } });
		s.a.hands = getOut;
		until(s, () => !s.a.run.drive, 60);
		const left = { ...carIn(s.a.run, s.id)! };
		s.a.hands = () => ({});
		s.run(60);
		agreed(s, { passenger: 2 });
		// Nobody at the wheel: the passenger's stick moves nothing.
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

	it('stays when the driver leaves the world, and can still get out', () => {
		const s = together();
		s.h.clients[0]!.close();
		s.run(60);
		expect(s.b.run.drive).toMatchObject({ seat: 'passenger' });
		expect(s.b.run.drive!.drivenBy).toBeUndefined();
		s.b.hands = getOut;
		s.run(30);
		expect(s.b.run.drive ?? null).toBeNull();
		expect(carIn(s.b.run, s.id)!.drivenBy).toBeUndefined();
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

describe("the car's seats (#2490)", () => {
	const ride = (seat: CarRide['seat'], over: Partial<CarRide> = {}): CarRide => ({
		key: 7,
		seat,
		pitch: 0,
		roll: 0,
		lift: 0,
		health: 3,
		dead: false,
		blown: false,
		...over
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

	it('are one each, first in wins, and the car is where its driver has it', () => {
		const cars = createRoomCars();
		for (const seat of [1, 2, 3]) cars.join(seat);
		expect(cars.pose(1, pose(1, 10, ride('driver'))).car).toBeDefined();
		expect(cars.pose(2, pose(1, 9, ride('passenger'))).car).toBeDefined();
		expect(cars.pose(3, pose(1, 9, ride('passenger')))).not.toHaveProperty('car');
		expect(cars.pose(3, pose(2, 9, ride('driver')))).not.toHaveProperty('car');
		// The passenger out: the driver still has it, and nobody is told it was left.
		cars.pose(2, pose(2, 8));
		expect(cars.down(3)).toEqual([]);
		expect(cars.pose(3, pose(3, 9, ride('passenger'))).car).toBeDefined();
		// The driver out: still the passenger's, until they are out too.
		cars.pose(1, pose(2, 11));
		cars.up(1, [
			{
				key: 7,
				x: 50,
				y: 0,
				z: 0,
				heading: 0,
				pitch: 0,
				roll: 0,
				lift: 0,
				health: 3,
				dead: false,
				blown: false,
				rev: 9
			}
		]);
		expect(cars.down(2)).toEqual([]);
		cars.pose(3, pose(4, 12, ride('passenger')));
		cars.pose(3, pose(5, 13));
		expect(cars.down(2)).toMatchObject([{ key: 7, x: 12 }]);
	});

	const rider = (over: Partial<Drive> = {}): Drive => {
		const car = kit.cars[0]!;
		return {
			...boardCar({ car, runs: true, seat: 'passenger' }, undefined),
			drivenBy: 1,
			...over
		};
	};
	const told = (drive: Drive, car: Partial<MovedCar>) => {
		const { id, x, y, z, heading, health, dead } = drive;
		const act = { kind: 'cars', cars: [{ id, x, y, z, heading, health, dead, ...car }] } as const;
		expect(isRunAct(act)).toBe(true);
		const foot = kit.code.seatedPilot(
			{ position: drive, yaw: 0, facing: 0, pitch: 0 } as never,
			drive,
			kit.code.STILL
		);
		return applyAct({ clock: 0, drive, foot } as never, rules, act);
	};

	it('put out the one who lost the race for a seat, and nobody else', () => {
		expect(told(rider(), { drivenBy: 1, seatFree: 'passenger' }).drive).toBeTruthy();
		// Somebody else has the passenger's: with the driver, or alone.
		expect(told(rider(), { drivenBy: 1 }).drive).toBeNull();
		expect(told(rider(), { drivenBy: 3, seatFree: 'driver' }).drive).toBeNull();
	});

	it("keep the car's harm the driver's to say: a hit on the passenger's page does none", () => {
		expect(hitCar(rider()).drive.health).toBe(rider().health);
		expect(told(rider(), { drivenBy: 1, seatFree: 'passenger', health: 1 }).drive!.health).toBe(1);
		expect(hitCar(rider({ drivenBy: undefined as never })).drive.health).toBeLessThan(
			rider().health
		);
	});

	it("burn and blow as the driver's page says, the passenger lost with the car", () => {
		const over = { drivenBy: 1, seatFree: 'passenger', health: 0, dead: true } as const;
		// Emptied there: its fuse is lit here, and kept while the word stays the same.
		const lit = told({ ...rider(), health: 0, dead: true, burning: { until: 9000 } }, over);
		expect(lit.drive?.burning).toEqual({ until: 9000 });
		// Blown there: the fuse here is cut to now, so this run's own step blows it, the pilot in it.
		const cut = told(lit.drive!, { ...over, blown: true });
		const was = { ...cut, death: { mia: null, hits: 0 } } as unknown as Run;
		const quiet = { ...rules, death: {} } as unknown as RunRules;
		const step = carFuses({ run: was } as RunStep, quiet);
		expect(step.run.drive!.blown).toBe(true);
		expect(lostWithCar(was, step, quiet).run.death.mia).toBeTruthy();
	});

	it('are offered in a car at a stop, never one rolling by', () => {
		const car = kit.cars[0]!;
		const at = { id: 0, x: car.x, y: car.y, z: car.z, heading: 0, health: 3, dead: false };
		const beside = { position: { x: car.x + 1, y: car.y, z: car.z } } as never;
		const offer = (over: Partial<MovedCar>) =>
			kit.code.carOffer([car], [{ ...at, drivenBy: 1, ...over }], () => 'whole', beside);
		expect(offer({ seatFree: 'passenger' })?.seat).toBe('passenger');
		expect(offer({ seatFree: 'driver' })?.seat).toBe('driver');
		expect(offer({ seatFree: 'passenger', speed: 5 })).toBeNull();
		expect(offer({})).toBeNull();
	});

	it('draw a third player’s passenger in the car its driver is drawn in', () => {
		const key = carKey(kit.cars[0]!);
		const at = (id: number, p: Pose) => ({ id, name: 'x', colour: '#2f6fe0', pose: p });
		const drawn = seatedRemotes(
			[
				at(2, pose(1, 5, ride('passenger', { key }))),
				at(1, pose(1, 9, ride('driver', { key }))),
				at(3, pose(1, 40))
			],
			null,
			kit.cars
		);
		expect(drawn.map((r) => r.pose.x)).toEqual([9, 9, 40]);
	});
});
