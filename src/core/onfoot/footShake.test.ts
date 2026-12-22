import { describe, expect, it } from 'vitest';
import {
	defaultFootShake as T,
	footShakeOf,
	footfallShake,
	giantShake,
	GIANT_STEP,
	hitShake,
	pickFootShake,
	pilotGroundShake,
	CAR_FEELS,
	CAR_NEAR,
	WORLD_JOLTS,
	worldJolt
} from './footShake';
import { boardCar, drivableCars } from '../drive/drive';

const pilot = { x: 0, y: 0, z: 0 };
const at = (x: number) => ({ x, y: 0, z: 0 });

describe('footfallShake', () => {
	it('is heavy when close and stronger the closer it is', () => {
		expect(footfallShake(pilot, at(5))).toBe(T.heavy);
		expect(footfallShake(pilot, at(T.heavyRange))).toBe(T.heavy);
		expect(footfallShake(pilot, at(30))).toBeGreaterThan(footfallShake(pilot, at(60)));
		expect(footfallShake(pilot, at(60))).toBeGreaterThan(0);
	});
	it('is nothing out of range', () => {
		expect(footfallShake(pilot, at(T.stepRange))).toBe(0);
		expect(footfallShake(pilot, at(500))).toBe(0);
	});
});

describe('hitShake', () => {
	it('falls off with distance and stops at range', () => {
		expect(hitShake(pilot, at(0))).toBe(T.hit);
		expect(hitShake(pilot, at(10))).toBeGreaterThan(hitShake(pilot, at(30)));
		expect(hitShake(pilot, at(T.hitRange))).toBe(0);
	});
	it('weighs a blast more', () => {
		expect(hitShake(pilot, at(10), true)).toBeGreaterThan(hitShake(pilot, at(10)));
	});
});

describe('footShakeOf', () => {
	it('takes the strongest, never the sum', () => {
		const one = footShakeOf(pilot, { hits: [at(5)], blasts: [], steps: [at(5)] });
		expect(one).toBe(T.heavy);
		const many = footShakeOf(pilot, {
			hits: [at(1), at(1)],
			blasts: [at(1)],
			steps: [at(2), at(3)]
		});
		expect(many).toBeLessThanOrEqual(T.heavy);
	});
	it('is nothing with nothing near', () => {
		expect(footShakeOf(pilot, { hits: [at(200)], blasts: [], steps: [at(300)] })).toBe(0);
		expect(footShakeOf(pilot, { hits: [], blasts: [], steps: [] })).toBe(0);
	});
});

describe('pickFootShake', () => {
	it('is on, off with ?footshake=off, and a quarter for reduced motion', () => {
		expect(pickFootShake('', false)).toBe(1);
		expect(pickFootShake('?footshake=off', false)).toBe(0);
		expect(pickFootShake('', true)).toBe(T.reducedMotion);
		expect(pickFootShake('?footshake=off', true)).toBe(0);
	});

	it("feels the Destroid's feet (#927) from a roof blocks away, where a pod's are lost", () => {
		expect(footfallShake(pilot, at(300))).toBe(0);
		const far = giantShake(pilot, at(300));
		expect(far).toBeGreaterThan(0.1);
		expect(giantShake(pilot, at(40))).toBeGreaterThan(far);
		expect(giantShake(pilot, at(GIANT_STEP.range))).toBe(0);
		expect(footShakeOf(pilot, { hits: [], blasts: [], steps: [], giants: [at(300)] })).toBe(far);
	});
});

describe('pilotGroundShake (#1498)', () => {
	const impact = { hits: [at(5)], blasts: [], steps: [] };
	it('shakes for an impact 5 m from the pilot on foot', () => {
		expect(pilotGroundShake(false, pilot, impact)).toBeGreaterThan(0);
	});
	it('does not shake for the same impact while driving', () => {
		expect(pilotGroundShake(true, pilot, impact)).toBe(0);
		expect(pilotGroundShake(true, pilot, { ...impact, hits: [], blasts: [at(5)] })).toBe(0);
		expect(pilotGroundShake(true, pilot, impact, [2.2])).toBe(0);
	});
	it('on foot keeps the stronger of the extra kicks', () => {
		expect(pilotGroundShake(false, pilot, impact, [2.2])).toBe(2.2);
	});
});

describe('worldJolt (#1628)', () => {
	const [parked] = drivableCars([
		{ item: 'rivercars/hatch', x: 0, y: 0, z: 0, yaw: 0, scale: 1, prop: 0 }
	]);
	const car = boardCar({ car: parked!, runs: true }, []);
	const onFoot = { drive: null };
	const driving = { drive: car };
	it('every jolt reaches a pilot out of the car, at its full size', () => {
		for (const kind of WORLD_JOLTS) expect(worldJolt(onFoot, kind, 1.5)).toBe(1.5);
		expect(worldJolt({}, 'strike', 1.5)).toBe(1.5);
	});
	it('an intruder going down does not rock a car', () => {
		expect(worldJolt(driving, 'down', 2.4)).toBe(0);
		expect(worldJolt(driving, 'down', 2.4, { x: car.x, y: car.y, z: car.z })).toBe(0);
	});
	it("the city's big moments still do: a building rumbling or falling, a wave's rumble and breach", () => {
		expect(worldJolt(driving, 'rumble', 1)).toBe(1);
		expect(worldJolt(driving, 'collapse', 3.9)).toBe(3.9);
		expect(worldJolt(driving, 'wave', 3)).toBe(3);
	});
	it('every kind is on one side of the split or the other, and only small hits are cut', () => {
		expect(WORLD_JOLTS.filter((k) => CAR_FEELS[k] === false)).toEqual(['down']);
		expect(WORLD_JOLTS.filter((k) => CAR_FEELS[k] === 'near')).toEqual(['strike']);
	});
	it('reads the drive off the run itself, so no call site can hand it a constant', () => {
		// The same run before and after boarding: only its `drive` changed.
		const run = { drive: null as typeof car | null };
		const far = { x: car.x + 200, y: car.y, z: car.z };
		expect(worldJolt(run, 'strike', 3, far)).toBe(3);
		run.drive = car;
		expect(worldJolt(run, 'strike', 3, far)).toBe(0);
	});
});

describe('a Destroid round near the car shakes the driver (#1735)', () => {
	const [parked] = drivableCars([
		{ item: 'rivercars/hatch', x: 40, y: 2, z: -70, yaw: 0, scale: 1, prop: 0 }
	]);
	const car = boardCar({ car: parked!, runs: true }, []);
	const driving = { drive: car };
	const off = (m: number) => ({ x: car.x + m * 0.6, y: car.y, z: car.z + m * 0.8 });
	it('is the strike blast, 42 m', () => {
		expect(CAR_NEAR).toBe(42);
	});
	it('a round landing beside the car jolts it at full size', () => {
		expect(worldJolt(driving, 'strike', 3, off(0))).toBe(3);
	});
	it('one near the edge of the radius less, falling with distance', () => {
		const near = worldJolt(driving, 'strike', 3, off(10));
		const edge = worldJolt(driving, 'strike', 3, off(CAR_NEAR - 2));
		expect(near).toBeLessThan(3);
		expect(edge).toBeGreaterThan(0);
		expect(edge).toBeLessThan(near);
	});
	it('one at or past the radius not at all', () => {
		expect(worldJolt(driving, 'strike', 3, off(CAR_NEAR))).toBe(0);
		expect(worldJolt(driving, 'strike', 3, off(CAR_NEAR + 1))).toBe(0);
		expect(worldJolt(driving, 'strike', 3, off(300))).toBe(0);
	});
	it('measures from the car on this tick, not from where it was parked', () => {
		const moved = { drive: { ...car, x: car.x + 100 } };
		expect(worldJolt(moved, 'strike', 3, off(0))).toBe(0);
		expect(worldJolt(moved, 'strike', 3, { x: car.x + 100, y: car.y, z: car.z })).toBe(3);
	});
	it('on foot, a round anywhere arrives at its full size, as before', () => {
		for (const m of [0, 10, CAR_NEAR, 300])
			expect(worldJolt({ drive: null }, 'strike', 1.2, off(m))).toBe(1.2);
	});
});
