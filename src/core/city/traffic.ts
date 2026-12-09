// Moving traffic in Macross City (#318): a few cars still driving out on the
// boulevard and some of the long streets, one lane each way, through the red
// lights (it is an evacuation). Engine-free and seeded from the city's seed;
// a car's place is a pure function of the clock, so nothing is stepped.
//
// The abandoned cars of layout.ts stay where they were left, except those
// standing in a driving lane: dressing.ts drops those, so no car drives
// through another.
import { seeded } from '../breach/random';
import { CARS, type ItemRef } from './kits';
import type { CityLayout, Street } from './layout';
import { levelsOf } from './levels';

export interface TrafficCar {
	readonly item: ItemRef;
	/** Metres along the lane at t = 0. */
	readonly phase: number;
	/** Metres a second. */
	readonly speed: number;
}

export interface Lane {
	/** The street's axis: 'x' runs along x at z = `at`. */
	readonly axis: 'x' | 'z';
	/** The lane's centre line across the street. */
	readonly at: number;
	readonly from: number;
	readonly to: number;
	/** Which way along the axis it drives. */
	readonly dir: 1 | -1;
	readonly cars: readonly TrafficCar[];
}

export interface CarPose {
	readonly x: number;
	readonly z: number;
	/** Radians about +y, 0 = +z, like a prop's. */
	readonly yaw: number;
}

/** Half a lane: a parked car whose middle is nearer the lane's line than this is in the way. */
export const LANE_HALF = 2.6;
/** About one car in this many metres of lane. */
const SPACING = 320;
const ALL_CARS: readonly ItemRef[] = [...CARS.car, ...CARS.sedan, ...CARS.van];

/** The boulevard (the street with the median) and every third other street carry traffic. */
export function drivenStreets(layout: CityLayout): Street[] {
	// Never one with a ramp or stair of the levels (#297) built into it.
	const ramps = levelsOf(layout).ramps;
	const blocked = (s: Street) =>
		ramps.some((r) =>
			s.axis === 'x'
				? r.z0 < s.at + s.width / 2 && r.z1 > s.at - s.width / 2 && r.x1 > s.from && r.x0 < s.to
				: r.x0 < s.at + s.width / 2 && r.x1 > s.at - s.width / 2 && r.z1 > s.from && r.z0 < s.to
		);
	return layout.streets.filter((s, i) => (s.median > 0 || i % 3 === 1) && !blocked(s));
}

export function trafficLanes(layout: CityLayout): Lane[] {
	const rnd = seeded(layout.seed * 7 + 318);
	const lanes: Lane[] = [];
	for (const s of drivenStreets(layout)) {
		const carriage = (s.width - s.median) / 2;
		for (const dir of [1, -1] as const) {
			const at = s.at + dir * (s.median / 2 + carriage / 2);
			const length = s.to - s.from;
			const n = Math.max(1, Math.floor(length / SPACING));
			const cars: TrafficCar[] = [];
			for (let i = 0; i < n; i++)
				cars.push({
					item: ALL_CARS[Math.floor(rnd() * ALL_CARS.length)]!,
					phase: ((i + rnd() * 0.6) / n) * length,
					speed: 10 + rnd() * 5
				});
			lanes.push({ axis: s.axis, at, from: s.from, to: s.to, dir, cars });
		}
	}
	return lanes;
}

/** Where a car is at `t` seconds: it drives the lane and comes round again from the start. */
export function carPose(
	lane: Lane,
	car: TrafficCar,
	t: number,
	out: { x: number; z: number; yaw: number } = { x: 0, z: 0, yaw: 0 }
): CarPose {
	const length = lane.to - lane.from;
	const d = (((car.phase + car.speed * t) % length) + length) % length;
	const along = lane.dir > 0 ? lane.from + d : lane.to - d;
	const heading = lane.dir > 0 ? 0 : Math.PI;
	out.x = lane.axis === 'x' ? along : lane.at;
	out.z = lane.axis === 'x' ? lane.at : along;
	out.yaw = lane.axis === 'x' ? Math.PI / 2 + heading : heading;
	return out;
}

/** True if a point stands in `lane`'s path. */
export function inLane(lane: Lane, x: number, z: number): boolean {
	const [along, across] = lane.axis === 'x' ? [x, z] : [z, x];
	return along >= lane.from && along <= lane.to && Math.abs(across - lane.at) < LANE_HALF;
}
