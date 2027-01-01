/**
 * Thrown off the Cyclone (#4093). David: "The invid should be able to knock you off
 * your bike with, you should be able to wipe out. Both should result in a tuck and roll".
 * A Scout's claw takes the rider off a moving bike, hitting something solid hard and
 * nearly head-on does, and a wheelie gone over (#3378) does as it did. Each ends the
 * same: they leave the saddle, tuck, roll and come up on their feet (onfoot/tumble),
 * and the bike goes down on its side and skids, whole, engine off (./wipeout).
 *
 * Which way they go is tried before they do: `throwOff` steps the pilot's own step
 * along each way there is, through the street as it will be with the bike going down
 * in it, and takes the first with room. So a throw goes over a low wall or a car only where there is somewhere to
 * land, and never off an edge or into a corner while there is another way.
 *
 * David's words are the roll and the two causes; every number is a guess
 * (taste:pacing), to change by riding it.
 */
import type { FootSurroundings } from '../onfoot/exit';
import { STEP_MS } from '../loop';
import { clamp } from '../math';
import { STAND_STILL, stepPilot, type Pilot, type PilotTuning } from '../onfoot/pilot';
import { TUMBLE } from '../onfoot/tumble';
import { CYCLONE_FLAT_OUT } from './cyclone';
import {
	carsWorld,
	leaveCar,
	type CarSeat,
	type Drive,
	type DriveEvent,
	type DriveTuning,
	type MovedCar,
	type ParkedCar
} from './drive';
import { slideCars } from './impact';
import { parkCar, withMoved } from './left';
import { goesDown } from './wipeout';

export interface ThrownTuning {
	/** A Scout's claw takes the rider off at this speed or faster (m/s); slower, it only shoves. */
	readonly claw: number;
	/** Into something solid at `from` m/s or faster, with at least `square` of that straight into it (45 degrees). */
	readonly crash: { readonly from: number; readonly square: number };
	/** How fast the rider leaves (m/s), at `claw` and flat out: 3 m from saddle to feet, to 8. */
	readonly pace: { readonly least: number; readonly most: number };
	/** Over a low thing: up at `hop` and along at `pace` (m/s), where that lands at least `past` m on. */
	readonly over: { readonly hop: number; readonly pace: number; readonly past: number };
	/** Thrown back off a wall, this share of that pace. */
	readonly back: number;
	/** The bike skids on at this at most (m/s), turning this fast (rad/s), and is heard to hit this hard (m/s). */
	readonly bike: { readonly skid: number; readonly spin: number; readonly bump: number };
}

export const THROWN: ThrownTuning = {
	claw: 5,
	crash: { from: 15, square: Math.SQRT1_2 },
	pace: { least: 3.4, most: 9.6 },
	over: { hop: 6, pace: 7, past: 3 },
	back: 0.65,
	bike: { skid: 9, spin: 1.4, bump: 12 }
};

/** `?thrown=off` (standard on Earth, #4093): `sim`. Off, a claw only shoves a rider, a wall only stops them, and a wheelie gone over leaves them on their feet. */
export function pickThrown(search: string): boolean {
	return new URLSearchParams(search).get('thrown')?.trim().toLowerCase() !== 'off';
}

interface Way {
	readonly x: number;
	readonly z: number;
}

/** How somebody is thrown. */
export interface Throw {
	/** Which way, of any length but 0. */
	readonly way: Way;
	/** How fast the bike went (m/s). */
	readonly speed: number;
	/** What it hit is there: over it, this way, if there is room beyond. */
	readonly over?: Way;
}

/** Whether `d`'s rider can be thrown at all: in the open saddle, their own, and none of its armour round them. */
export const canThrow = (d: Drive, t: DriveTuning): t is DriveTuning & { thrown: ThrownTuning } =>
	!!t.thrown && !!t.classes[d.cls].bike && d.drivenBy === undefined && !d.armour?.k;

/**
 * How the step from `was` to `now` throws `was`'s rider, or null: it ran into something
 * solid, hard and nearly head-on by the way it was going. `cars`: how hard into a car.
 * What it breaks and rides over never stops it, and a lawn's edge is no wall.
 */
export function crashed(
	was: Drive,
	now: Drive,
	event: DriveEvent,
	cars: number,
	t: ThrownTuning
): Throw | null {
	const speed = Math.hypot(was.vx, was.vz);
	const into = Math.max(event.ram?.speed ?? 0, cars);
	if (speed < t.crash.from || into < speed * t.crash.square) return null;
	const over = { x: was.vx, z: was.vz };
	// Back off it, or along it: the way the bike came away. Stopped dead, the way it came.
	const off = { x: now.vx, z: now.vz };
	const way = Math.hypot(off.x, off.z) > 0.5 ? off : { x: -was.vx, z: -was.vz };
	return { way, speed, over };
}

/** Ways to try, off the one they are thrown (radians). */
const TURNS = [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8] as const;
/** Got this far (m) and no further is no room, while another way has more. */
const ROOM = 2;
/** The longest any of it is looked ahead (steps). */
const LOOKS = 150;
/** The longest the falling bike is looked ahead to find where it comes to rest (steps). */
const REST_LOOKS = 240;

const moves = (m: MovedCar | undefined): boolean =>
	!!m && (m.vx !== undefined || m.vz !== undefined || m.vy !== undefined);

const unit = ({ x, z }: Way): Way => {
	const n = Math.hypot(x, z) || 1;
	return { x: x / n, z: z / n };
};
const turned = ({ x, z }: Way, by: number): Way => ({
	x: x * Math.cos(by) + z * Math.sin(by),
	z: z * Math.cos(by) - x * Math.sin(by)
});

/** The street `i` steps from the throw. */
type StreetAt = (i: number) => FootSurroundings;

/**
 * The street from the throw on: what the bike it left (in `moved`, going down) and any
 * car it shoved do is their own step's (./impact `slideCars`), worked out as it is asked for.
 * `slides`: they have a step to go before the rider's first.
 * `rest`: where the bike (`id`) comes to rest, and the street there without it.
 */
function streetFrom(
	world: FootSurroundings,
	cars: readonly ParkedCar[],
	moved: readonly MovedCar[],
	id: number,
	slides: boolean,
	t: DriveTuning
): {
	readonly street: StreetAt;
	readonly rest: { readonly bike: MovedCar; readonly open: FootSurroundings };
} {
	const at: FootSurroundings[] = [];
	const states: (readonly MovedCar[])[] = [];
	let now: readonly MovedCar[] = moved;
	const on = () => (now = slideCars(now, cars, world, null, STEP_MS, t) ?? now);
	if (slides) on();
	states.push(now);
	const state = (i: number) => {
		while (states.length <= i) {
			on();
			states.push(now);
		}
		return states[i]!;
	};
	const street: StreetAt = (i) => {
		while (at.length <= i) at.push(carsWorld(world, cars, state(at.length)));
		return at[i]!;
	};
	let k = 0;
	let bike = state(0).find((c) => c.id === id)!;
	while (k < REST_LOOKS && moves(bike)) {
		k++;
		bike = state(k).find((c) => c.id === id)!;
	}
	return { street, rest: { bike, open: carsWorld(world, cars, state(k), id) } };
}

/** `pilot` thrown, hands off: where they are once they are up. Null: down on something higher than `most` (m). `'long'`: not up in time. */
function comesUp(
	pilot: Pilot,
	street: StreetAt,
	foot: PilotTuning,
	most: number
): Pilot | 'long' | null {
	let p = pilot;
	for (let i = 0; i < LOOKS; i++) {
		const { x, y, z } = p.position;
		const near = street(i).near(x, z, 2.5, y - 3, y + foot.height + 3);
		p = stepPilot(p, STAND_STILL, STEP_MS, foot, near).pilot;
		if (p.grounded && p.position.y > most) return null;
		if (!p.tumble) return p;
	}
	return 'long';
}

/** Where `throwOff` throws them: the street without the bike, and every car as this step has left it. */
export interface ThrownInto {
	readonly world: FootSurroundings;
	readonly cars: readonly ParkedCar[];
	readonly moved: readonly MovedCar[] | undefined;
	/** The cars' own step is still to come in this tick (core/run `skidded`), before the rider's next. */
	readonly slides: boolean;
	/** Whether the bike at `at` is perched where its rider could never get back to it (#4448, ./armourStep `perched`). */
	readonly perched?: (at: Pick<MovedCar, 'x' | 'y' | 'z'>, open: FootSurroundings) => boolean;
}

/**
 * `d`'s rider thrown off it as `how` says, looking where they looked (`was`), and the
 * bike going down. Null where there is no room to come off at all, or where the bike
 * would be left perched out of reach (#4448).
 */
export function throwOff(
	d: Drive,
	{ world, cars, moved, slides, perched }: ThrownInto,
	was: Pilot,
	foot: PilotTuning,
	clock: number,
	{ way, speed, over }: Throw,
	tuning: DriveTuning & { readonly thrown: ThrownTuning }
): { readonly pilot: Pilot; readonly car: MovedCar } | null {
	const t = tuning.thrown;
	const car = cars[d.id]!;
	const aloft = !!d.air || d.vy !== 0;
	const to = unit(way);
	const nose = { x: Math.sin(d.heading), z: Math.cos(d.heading) };
	/** How far to the bike's right `along` goes, of 1. */
	const right = (along: Way) => along.x * nose.z - along.z * nose.x;
	const open = carsWorld(world, cars, moved, d.id);
	// Up on a roof or perch (#3299, #4448), nobody comes off it.
	if (!aloft && perched?.(d, open)) return null;
	const spots = new Map<CarSeat, Pilot | null>();
	/** Off the side they are thrown to, so they never go across the bike. */
	const beside = (along: Way): Pilot | null => {
		const by = right(along);
		const seat = Math.abs(by) < 0.1 ? d.seat : by > 0 ? 'passenger' : 'driver';
		if (!spots.has(seat)) spots.set(seat, leaveCar({ ...d, seat }, car, open, foot, aloft));
		return spots.get(seat)!;
	};
	const first = beside(to);
	if (!first) return null;
	const gone = Math.hypot(d.vx, d.vz);
	const keeps = gone > t.bike.skid ? t.bike.skid / gone : 1;
	const down = goesDown(
		{
			...parkCar(d, clock),
			vx: d.vx * keeps,
			vz: d.vz * keeps,
			spin: d.wheelie ? 0 : right(to) < 0 ? -t.bike.spin : t.bike.spin
		},
		d
	);
	const { street, rest } = streetFrom(world, cars, withMoved(moved, down), d.id, slides, tuning);
	const landed = rest.bike.vy === undefined;
	if (landed && perched?.(rest.bike, rest.open)) return null;
	const fast = clamp((speed - t.claw) / (CYCLONE_FLAT_OUT - t.claw), 0, 1);
	const pace = t.pace.least + (t.pace.most - t.pace.least) * fast;
	/** Thrown `along` at `v`, up at `hop`; with none, straight into the roll, which no edge lets by. */
	const leaving = (along: Way, v: number, hop: number): Pilot => {
		const from = beside(along) ?? first;
		const back = along.x * nose.x + along.z * nose.z < -0.3;
		const facing = Math.atan2(along.x, along.z) + (back ? Math.PI : 0);
		return {
			...from,
			position: hop ? { ...from.position, y: from.position.y + TUMBLE.from } : from.position,
			facing: Math.atan2(Math.sin(facing), Math.cos(facing)),
			yaw: was.yaw,
			pitch: was.pitch,
			vx: along.x * v,
			vz: along.z * v,
			vy: hop,
			grounded: !hop,
			tumble: { ...(hop ? {} : { down: 0 }), ...(back ? { back: true as const } : {}) }
		};
	};
	const ground = aloft ? (landed ? rest.bike.y : -Infinity) : first.position.y;
	const most = aloft ? (landed ? rest.bike.y + foot.stepUp : Infinity) : ground + foot.stepUp;
	let long = false;
	/** How far that gets them (m), along `on` if it is given. Null: off an edge, or up on something. */
	const gets = (p: Pilot, on?: Way): number | null => {
		const up = comesUp(p, street, foot, most);
		if (up === 'long') {
			long = true;
			return null;
		}
		const end = up?.position;
		if (!end || end.y < ground - foot.ledge) return null;
		const [dx, dz] = [end.x - p.position.x, end.z - p.position.z];
		return on ? dx * on.x + dz * on.z : Math.hypot(dx, dz);
	};
	let pilot: Pilot | undefined;
	if (over) {
		const on = unit(over);
		const p = leaving(on, t.over.pace, t.over.hop);
		if ((gets(p, on) ?? 0) >= t.over.past) pilot = p;
	}
	const off = Math.max(t.pace.least, over ? pace * t.back : pace);
	// In the air first, and where that would take them off an edge, along the ground.
	for (const hop of aloft ? [TUMBLE.hop] : [TUMBLE.hop, 0]) {
		let furthest = -1;
		if (pilot) break;
		for (const by of TURNS) {
			const p = leaving(turned(to, by), off, hop);
			const far = gets(p);
			if (far === null || far <= furthest) continue;
			furthest = far;
			pilot = p;
			if (far >= ROOM) break;
		}
	}
	if (pilot) return { pilot, car: down };
	// A fall longer than it looks ahead: the way they are thrown. Otherwise every way went off an edge or up on something.
	return long ? { pilot: leaving(to, off, aloft ? TUMBLE.hop : 0), car: down } : null;
}
