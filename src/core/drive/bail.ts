/**
 * Jumping off the Cyclone at speed (#3816; standard since #4042, David's word on
 * #4034): Get off works however fast it goes. Its rider comes off with its speed
 * and slides to a stop (`slidOff`, onfoot/pilot `SLIDE`), and the bike rolls on
 * by itself with its engine running, which the Invid feel and go after
 * (`runsLoose`, core/run `pulsesOf`), to a stop or the first wall. Then it is
 * silent, parked as any, and has to be fetched.
 *
 * It rolls by the ride's own step (`stepDrive`) with nobody's hands on it, so
 * it breaks, shoves and stops against what it would with a rider, and is never
 * carried through a wall. Plain data on the car's record (`MovedCar.loose`).
 *
 * That a bike is sent off as bait is invented (the ticket); every number is a
 * guess (taste:pacing), not yet seen by David.
 */
import type { FootSurroundings } from '../onfoot/exit';
import type { Pilot } from '../onfoot/pilot';
import {
	carsWorld,
	engineOn,
	slowEnoughToLeave,
	stepDrive,
	STILL,
	type Drive,
	type DriveEvent,
	type DriveStreet,
	type DriveTuning,
	type MovedCar,
	type ParkedCar
} from './drive';
import type { DriveFence } from './fence';
import { fireOf } from './fuse';
import { shoveCars, type NearCar } from './impact';
import { parkCar, withMoved } from './left';

interface BailTuning {
	/** It slows by this (m/s²) with nobody on it: 116 m from its plain top, some 300 flat out, most of the main street. */
	readonly drag: number;
	/** Into something at this speed or faster (m/s), it is done there; slower, it scrapes along it. */
	readonly stops: number;
}

export const BAIL: BailTuning = { drag: 5, stops: 3 };

/** Whether Get off now is a jump from a rolling bike: on its wheels, and too fast to step off. */
export function jumpsOff(d: Drive, t: DriveTuning): boolean {
	return (
		!!t.classes[d.cls].bike && d.drivenBy === undefined && !d.air && !d.vy && !slowEnoughToLeave(d)
	);
}

/** The bike as its rider jumps off it: `parkCar`, still going. */
export const sentOn = (d: Drive, clock: number): MovedCar => ({
	...parkCar(d, clock),
	vx: d.vx,
	vz: d.vz,
	loose: engineOn(d) ? 'running' : 'off'
});

/** The rider as they jump off it, `beside` it: looking where they looked (`was`), and sliding with its speed. */
export const slidOff = (beside: Pilot, d: Drive, was: Pilot): Pilot => ({
	...beside,
	yaw: was.yaw,
	pitch: was.pitch,
	vx: d.vx,
	vz: d.vz,
	slide: true
});

/** Whether `m` rolls on with nobody on it and its engine running. */
export const runsLoose = (m: MovedCar): boolean => m.loose === 'running' && !m.dead && !m.blown;

/** Slower than this (m/s) it stands. */
const STANDS = 0.3;

/** What a loose bike meets on its way: the street as the driven car has it. */
export interface LooseStreet {
	readonly cars: readonly ParkedCar[];
	readonly world: FootSurroundings;
	readonly fence: DriveFence | null;
	readonly street: DriveStreet;
	/** The cars it may shove this step (./impact `nearCars`). */
	readonly near: readonly NearCar[];
	/** Whether it may go no further there: the sandstorm's heart, where nobody could fetch it. */
	readonly ends: (at: { readonly x: number; readonly z: number }, heading: number) => boolean;
}

/**
 * One fixed step of `m`, rolling loose: every moved car after it, and what it
 * ran into. Wrecked on the way it is no longer loose, and skids as any shoved
 * car does (./impact `slideCars`).
 */
export function rollLoose(
	m: MovedCar,
	moved: readonly MovedCar[],
	{ cars, world, fence, street, near, ends }: LooseStreet,
	dtMs: number,
	t: DriveTuning
): { readonly cars: readonly MovedCar[]; readonly event: DriveEvent | null } {
	const car = cars[m.id];
	if (!m.loose || !car) return { cars: moved, event: null };
	const { loose, vx = 0, vz = 0, ...rest } = m;
	if (m.dead || m.blown) return { cars: withMoved(moved, { ...rest, vx, vz }), event: null };
	const was: Drive = {
		id: m.id,
		cls: car.cls,
		x: m.x,
		y: m.y,
		z: m.z,
		heading: m.heading,
		health: m.health,
		dead: false,
		...(m.tilt ? { tilt: m.tilt } : {}),
		...fireOf(m),
		vx,
		vz,
		vy: m.vy ?? 0,
		...(m.vy !== undefined ? { air: true as const } : {}),
		steer: 0,
		seat: 'driver',
		roll: 0,
		pitch: 0,
		gas: 0,
		boost: 0
	};
	const k = t.classes[car.cls];
	const { drag, stops } = BAIL;
	const coasting = { ...t, classes: { ...t.classes, [car.cls]: { ...k, drag } } };
	const open = carsWorld(world, cars, moved, [m.id, ...near.map((o) => o.car.id)]);
	const ran = stepDrive(was, car, STILL, open, dtMs, coasting, fence, street);
	const hit = near.length ? shoveCars(ran.drive, car, near, t, was) : null;
	const now = hit?.drive ?? ran.drive;
	let after = moved;
	for (const c of hit?.struck ?? []) after = withMoved(after, c);
	const bump = Math.max(ran.event.bump ?? 0, hit?.bump ?? 0);
	const speed = Math.hypot(now.vx, now.vz);
	const down = !now.air && !now.vy;
	const done = bump >= stops || (down && speed < STANDS) || ends(now, now.heading);
	const next: MovedCar = {
		...parkCar(now),
		...(m.doorOpen === undefined ? {} : { doorOpen: m.doorOpen }),
		...(m.loadedAt === undefined ? {} : { loadedAt: m.loadedAt }),
		...(done ? {} : { vx: now.vx, vz: now.vz, loose })
	};
	const nose = { x: Math.sin(was.heading), z: Math.cos(was.heading) };
	const at = { x: now.x + nose.x * car.hd, y: now.y + car.h * 0.5, z: now.z + nose.z * car.hd };
	const event: DriveEvent = {
		...ran.event,
		...(bump ? { bump } : {}),
		...(hit?.shoved.length ? { shoved: hit.shoved } : {}),
		// Hard into a wall: the clang, from where it is.
		...((ran.event.bump ?? 0) >= t.impacts.smash
			? { struck: [{ key: -1, at, speed: ran.event.bump!, hard: true as const }] }
			: {})
	};
	return { cars: withMoved(after, next), event };
}

/** The moved cars as drawn `alpha` of the way through a step: one rolling loose, fast, part of the way to where it is. */
export function rollingShown(
	moved: readonly MovedCar[] | undefined,
	alpha: number,
	stepMs: number
): readonly MovedCar[] | undefined {
	if (!moved?.some((m) => m.loose)) return moved;
	const back = ((1 - alpha) * stepMs) / 1000;
	return moved.map((m) =>
		m.loose ? { ...m, x: m.x - (m.vx ?? 0) * back, z: m.z - (m.vz ?? 0) * back } : m
	);
}
