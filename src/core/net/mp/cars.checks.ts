// What cars.test.ts and cars.sweep.test.ts share (#2713).
import type { CarRide, CarUp, Pose } from './messages';

export const ride = (key: number, over: Partial<CarRide> = {}): CarRide => ({
	key,
	seat: 'driver',
	pitch: 0,
	roll: 0,
	lift: 0,
	health: 3,
	dead: false,
	blown: false,
	...over
});
export const pose = (tick: number, x: number, car?: CarRide): Pose => ({
	tick,
	body: 'pilot',
	form: 'fighter',
	progress: 0,
	stand: 0,
	park: 0,
	x,
	y: 0,
	z: 5,
	qx: 0,
	qy: 0,
	qz: 0,
	qw: 1,
	...(car ? { car } : {})
});
export const up = (key: number, x: number, rev = 0): CarUp => ({
	key,
	x,
	y: 0,
	z: 0,
	heading: 0,
	health: 3,
	dead: false,
	blown: false,
	pitch: 0,
	roll: 0,
	lift: 0,
	rev
});
