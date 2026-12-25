// The room's cars (#2489): who drives which, who may change one, and what each
// seat is told; the wire they cross; and the name every page has for a car.
import { describe, expect, it } from 'vitest';
import { applyAct, isRunAct } from '../acts';
import { carOffer, carsWorld, drivableCars, aimAtCars, nearCars, type MovedCar } from '../../drive';
import { createPilot } from '../../onfoot/pilot';
import type { RunRules, Run } from '../../run';
import { CARS_A_SNAP, CARS_MOST, carKey, createRoomCars, drawnCars, fadedCars } from './cars';
import { createPoseTrack } from './interp';
import type { Pose } from './messages';
import { createRoom } from './room';
import { seatPose } from './seat';
import { decodeSnap, encodeSnap } from './snap';
import { MP_VERSION } from './messages';
import { isRoomDown, isRoomUp } from './wire';
import { ride, pose, up } from './cars.checks';

describe("the room's cars (#2489)", () => {
	it('one driver a car, first in wins: a second claim is taken off the pose the others see', () => {
		const cars = createRoomCars();
		cars.join(1);
		cars.join(2);
		expect(cars.pose(1, pose(1, 10, ride(7))).car?.key).toBe(7);
		expect(cars.pose(2, pose(1, 10, ride(7)))).not.toHaveProperty('car');
		// The first out, the second's next claim stands.
		cars.pose(1, pose(2, 11));
		expect(cars.pose(2, pose(2, 11, ride(7))).car?.key).toBe(7);
	});

	it('tells everyone where a car was left, once, and a new seat of every car', () => {
		const cars = createRoomCars();
		cars.join(1);
		cars.join(2);
		cars.pose(1, pose(1, 10, ride(7)));
		// Driven, it rides its driver's pose.
		expect(cars.down(2)).toEqual([]);
		cars.pose(1, pose(2, 11));
		expect(cars.down(2)).toMatchObject([{ key: 7, x: 10, z: 5, by: 1 }]);
		expect(cars.down(2)).toEqual([]);
		cars.join(3);
		expect(cars.down(3)).toMatchObject([{ key: 7, x: 10 }]);
	});

	it('takes a change from who knows the car as it is, and refuses a stale or a driven one', () => {
		const cars = createRoomCars();
		cars.join(1);
		cars.join(2);
		cars.up(1, [up(7, 10)]);
		const [first] = cars.down(2);
		expect(first).toMatchObject({ key: 7, x: 10, by: 1 });
		cars.up(2, [up(7, 20, first!.rev)]);
		expect(cars.down(1).at(-1)).toMatchObject({ x: 20, by: 2 });
		// Seat 1 had not heard: refused, and told how it stands.
		cars.up(1, [up(7, 30, first!.rev)]);
		expect(cars.down(1)).toMatchObject([{ x: 20, by: 2 }]);
		// Driven by 2: nobody else's to change.
		cars.pose(2, pose(1, 40, ride(7)));
		cars.up(1, [up(7, 50, 999)]);
		cars.pose(2, pose(2, 41));
		expect(cars.down(1)).toMatchObject([{ x: 40 }]);
	});

	it('is bounded: so many cars a snapshot, so many a room', () => {
		const cars = createRoomCars();
		cars.join(1);
		for (let k = 1; k <= CARS_MOST + 50; k++) cars.up(1, [up(k, k)]);
		expect(cars.count).toBe(CARS_MOST);
		expect(cars.down(1)).toHaveLength(CARS_A_SNAP);
	});

	it('says a car again now and then, so a lost snapshot is made good', () => {
		const cars = createRoomCars();
		cars.join(1);
		cars.up(1, [up(7, 10)]);
		cars.down(1);
		cars.again();
		expect(cars.down(1)).toMatchObject([{ key: 7 }]);
	});
});

describe('a car on the wire (#2489)', () => {
	it('crosses the door both ways, checked, and a bad one is refused', () => {
		const input = { kind: 'input', records: [], pose: pose(1, 2, ride(7)), cars: [up(8, 1)] };
		expect(isRoomUp(input)).toBe(true);
		expect(isRoomUp({ ...input, cars: [{ ...up(8, 1), x: NaN }] })).toBe(false);
		expect(isRoomUp({ ...input, pose: pose(1, 2, ride(-1)) })).toBe(false);
		const snap = { kind: 'snap', data: [1, 0], ack: null, cars: [{ ...up(8, 1), by: 2 }] };
		expect(isRoomDown(snap)).toBe(true);
		expect(isRoomDown({ ...snap, cars: [up(8, 1)] })).toBe(false);
	});

	it('a car may say the height it rolls about, a number (#2992)', () => {
		const thrown = { ...up(8, 1), roll: 3, mid: 0.75 };
		const input = { kind: 'input', records: [], pose: null, cars: [thrown] };
		const snap = { kind: 'snap', data: [1, 0], ack: null, cars: [{ ...thrown, by: 2 }] };
		expect([isRoomUp(input), isRoomDown(snap)]).toEqual([true, true]);
		expect(isRoomUp({ ...input, cars: [{ ...thrown, mid: '0.75' }] })).toBe(false);
	});

	it('a page that does not know of that height is turned away (#2992)', () => {
		const out = createRoom().receive(1, { kind: 'hello', v: 13, name: 'Old' });
		expect(out[0]?.message.kind).toBe('refused');
	});

	it('rides a packed snapshot whole', () => {
		const car = ride(8_123_456_789, { pitch: 0.1, roll: -0.2, lift: 0.05, health: 1, dead: true });
		const snap = { tick: 9, players: [{ id: 2, pose: pose(4, 3, car) }] };
		expect(decodeSnap(encodeSnap(snap))).toEqual(snap);
	});

	it('is drawn between poses in the car, and never halfway out of it', () => {
		const track = createPoseTrack({ delayMs: 0 });
		track.push(pose(0, 0, ride(7)));
		track.push(pose(10, 10, ride(7, { pitch: 0.2 })));
		track.push(pose(20, 12));
		track.sample(0);
		const seen: Pose[] = [];
		const slow = createPoseTrack({ delayMs: 250 });
		for (const p of [pose(0, 0, ride(7)), pose(10, 10, ride(7, { pitch: 0.2 })), pose(20, 12)])
			slow.push(p);
		for (let ms = 0; ms < 400; ms += 1000 / 60) seen.push(slow.sample(ms)!);
		const inside = seen.filter((p) => p.car);
		expect(inside.some((p) => p.car!.pitch > 0.02 && p.car!.pitch < 0.18)).toBe(true);
		for (const p of seen) if (p.x > 10) expect(p).toMatchObject({ x: 12 });
	});

	it('an old page is turned away: the protocol moved on', () => {
		const out = createRoom().receive(1, { kind: 'hello', v: 9, name: 'Old' });
		expect(MP_VERSION).toBeGreaterThan(9);
		expect(out[0]?.message.kind).toBe('refused');
	});

	it("the seat's pose names the car it drives", () => {
		const stock = drivableCars([
			{ item: 'rivercars/hatch', x: 4, y: 0, z: 9, yaw: 0, scale: 1, prop: 0 }
		]);
		const drive = {
			id: 0,
			cls: 'car',
			x: 30,
			y: 0,
			z: 40,
			heading: 1,
			health: 2,
			dead: false,
			vx: 0,
			vz: 0,
			vy: 0,
			steer: 0,
			seat: 'driver',
			roll: 0.01,
			pitch: 0.02,
			gas: 0,
			boost: 0,
			tilt: { pitch: 0.1, roll: 0, lift: 0.03 }
		} as const;
		const craft = {
			position: { x: 0, y: 0, z: 0 },
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			speed: 0
		};
		const foot = createPilot({ x: 30, y: 0, z: 40 }, 1);
		const p = seatPose({ craft, foot, mode: null, drive }, 3, stock);
		expect(p.car).toMatchObject({ key: carKey(stock[0]!), seat: 'driver', health: 2, lift: 0.03 });
		expect(p.car!.pitch).toBeCloseTo(0.12, 4);
	});
});

describe('a car another player drives, in this run (#2489)', () => {
	const stock = drivableCars([
		{ item: 'rivercars/hatch', x: 0, y: 0, z: 0, yaw: 0, scale: 1, prop: 0 }
	]);
	const at: MovedCar = { id: 0, x: 20, y: 0, z: 0, heading: 0, health: 3, dead: false };
	const theirs: MovedCar = { ...at, drivenBy: 2 };
	const nowhere = { near: () => [] };

	it('is offered to nobody, solid to nobody, shoved by nobody and shot by nobody', () => {
		const beside = createPilot({ x: 21.5, y: 0, z: 0 }, 0);
		const whole = () => 'whole' as const;
		const round = {
			from: { x: 20, y: 0.7, z: -30 },
			to: { x: 20, y: 0.7, z: 30 },
			travelMs: 10,
			damage: 1
		};
		const meets = (c: MovedCar) => ({
			offer: !!carOffer(stock, [c], whole, beside),
			solid: carsWorld(nowhere, stock, [c]).near(20, 0, 3, -1, 3).length > 0,
			shoved: nearCars([{ ...stock[0]!, id: 0 }], [c], whole, { id: 9, x: 20, y: 0, z: 2 }, 9)
				.length,
			shot: aimAtCars(stock, [c], null, [round], [], 0).length
		});
		expect(meets(at)).toEqual({ offer: true, solid: true, shoved: 1, shot: 1 });
		expect(meets(theirs)).toEqual({ offer: false, solid: false, shoved: 0, shot: 0 });
	});

	it('is set by an act, checked as any act off the wire', () => {
		const act = { kind: 'cars', cars: [theirs] } as const;
		expect(isRunAct(act)).toBe(true);
		expect(isRunAct({ kind: 'cars', cars: [{ ...theirs, x: 'here' }] })).toBe(false);
		const rules = { drive: { cars: stock } } as unknown as RunRules;
		const run = applyAct({ clock: 0 } as Run, rules, act);
		expect(run.cars).toEqual([theirs]);
	});

	it('is refused by the act with a roll height that is no number (#2992)', () => {
		const act = (mid: unknown) => ({
			kind: 'cars',
			cars: [{ ...at, tilt: { pitch: 0, roll: 3, lift: 0, mid } }]
		});
		expect([act(0.75), act('0.75'), act(NaN)].map(isRunAct)).toEqual([true, false, false]);
	});

	it('blows on this page as on its driver’s: burning here when the word comes, once', () => {
		const rules = { drive: { cars: stock } } as unknown as RunRules;
		const burning = { ...theirs, health: 0, dead: true, burning: { until: 9000 } };
		const blown = { ...theirs, health: 0, dead: true, blown: true as const };
		const from = (cars: MovedCar[]) =>
			applyAct({ clock: 5000, cars } as unknown as Run, rules, { kind: 'cars', cars: [blown] });
		// Its fuse here is cut to now, so the run's own step blows it, fireball and all.
		expect(from([burning]).cars![0]).toMatchObject({ burning: { until: 5000 } });
		expect(from([burning]).cars![0]).not.toHaveProperty('blown');
		// A car this run never saw burn is found a wreck.
		expect(from([]).cars![0]).toMatchObject({ blown: true });
	});

	it('is drawn where its driver is drawn, not where the last snapshot put it', () => {
		const remote = {
			id: 2,
			name: 'Lisa',
			colour: '#2f6fe0',
			pose: pose(1, 18, ride(carKey(stock[0]!), { pitch: 0.1 }))
		};
		const [car] = drawnCars([theirs], [remote], stock)!;
		expect(car).toMatchObject({ id: 0, x: 18, z: 5, tilt: { pitch: 0.1, roll: 0, lift: 0 } });
		// Not one more for a car this run has not taken off the street yet.
		expect(drawnCars([], [remote], stock)).toEqual([]);
	});
});

describe('the cars drawn faded (#3049)', () => {
	const cars = drivableCars(
		[0, 40].map((x) => ({
			...{ item: 'rivercars/taxi', x, y: 0, z: 10 },
			...{ yaw: 0, scale: 1, prop: -1 }
		}))
	);
	const inCar = (id: number, car: number, seat: 'driver' | 'passenger', away: object = {}) => ({
		...{ id, name: `P${id}`, colour: '#2f6fe0', ...away },
		pose: pose(1, 0, ride(carKey(cars[car]!), { seat }))
	});
	const own = (id: number) => ({ id, position: { x: 0, y: 0, z: 0 }, facing: 0 });
	const stalled = { stalled: true };

	it('are those everybody in is stalled or dropped, never the one this page’s pilot is in', () => {
		const faded = (remotes: Parameters<typeof fadedCars>[0], mine: number | null = null) => [
			...fadedCars(remotes, mine === null ? null : own(mine), cars)
		];
		expect(faded([inCar(1, 1, 'driver', stalled)])).toEqual([1]);
		expect(faded([inCar(1, 0, 'driver', { held: true })])).toEqual([0]);
		expect(faded([inCar(1, 1, 'driver')])).toEqual([]);
		// Somebody in it is still there.
		expect(faded([inCar(1, 1, 'driver', stalled), inCar(2, 1, 'passenger')])).toEqual([]);
		expect(faded([inCar(1, 1, 'driver'), inCar(2, 1, 'passenger', stalled)])).toEqual([]);
		expect(faded([inCar(1, 1, 'driver', stalled)], 1)).toEqual([]);
		expect(faded([inCar(1, 1, 'driver', stalled)], 0)).toEqual([1]);
	});
});
