/**
 * Lifts in the tall buildings (#465). David: "elevators in the taller
 * buildings". A pilot on foot walks up to the lift doors in the lobby, they
 * open, the pilot steps into the car, and only there, with the car stopped,
 * the buttons on its wall take the reticle: a button for every floor and the
 * roof (#571, #577, core/city/liftButtons). One press picks one: the
 * doors close, and the car carries the pilot up or down the shaft in real
 * time (#634), easing in and out, the box over the doors counting the floors
 * as it passes them, and the doors open on the floor picked. (`?liftride=off`
 * keeps #465's ride: the screen dips to black and the pilot is set down on
 * the new floor.)
 *
 * Which buildings: those tall enough for a roof exit (#409), ROOF_ACCESS_FROM
 * (28 m) and up. Where: in a shaft of its own at the open stair's near end
 * (#533), its doors onto the stair's near landing, on every floor the stair
 * serves and inside the headhouse on the roof where the stair comes out there.
 * The landing is floor on every storey and opens onto the spine, so the doors
 * are always reachable and the pilot always has floor to step out onto.
 * The doorway is cut through the shaft's inner wall (interior.ts liftWalls,
 * #571), and the shaft is the car: its doors are #420's shutters, drawn just
 * proud of its face, with the floor indicator over them outside and in
 * (render/city/liftView). Between floors the car is drawn on its own
 * (render/city/liftCarView, #634).
 *
 * Engine-free: the doors' places here, the ride's beats in `createLiftRide`.
 */
import { seeded } from '../breach/random';
import type { Building, CityLayout } from './layout';
import { CAR_HEIGHT, CORE_WALL, LIFT_DOOR, type Interior } from './interior';
import type { ShutterDoor } from './shutters';
import {
	chooseFrame,
	CORE,
	interiorSeed,
	ROOF_ACCESS_FROM,
	STAIR_PLAN,
	sub,
	toWorld,
	type XZ
} from './stairFrame';

/**
 * The lift's doors and the ride's pace. Pacing guesses, not yet seen by David.
 */
export const LIFTS = {
	/** Only buildings this tall (m over their own ground) have one: the roof exits' line (#409). */
	from: ROOF_ACCESS_FROM,
	/** The doorway's width, centred on the shaft's inner end (#533). */
	width: LIFT_DOOR.width,
	/** Its head over the floor: the stair door's. */
	height: LIFT_DOOR.height,
	/**
	 * Where the pilot rides, and is set down: this far in from the doors (m),
	 * half a metre inside the car, so the camera behind has the rest of it.
	 */
	stand: CORE_WALL + 0.5,
	/** Nearer than this (m on plan) at the doors' level, they open: the call. */
	open: 2.2,
	/** Farther, they close behind. */
	close: 3,
	/** Metres between the pilot's feet and the doors' sill: more, and it is another floor's. */
	level: 1.5,
	/** Seconds: the doors close; then the car travels; then the screen goes to black, and comes back with the doors opening. */
	shut: 0.5,
	/** Seconds a floor passes in, and the longest the travel takes however far it goes (#571). */
	perFloor: 0.4,
	travel: 4,
	dark: 0.2,
	hold: 0.15,
	light: 0.3,
	/**
	 * The car in real time (#634): its top speed (m/s) and how hard it pulls
	 * away and slows (m/s²). A tower's express lift: a floor in about two
	 * seconds, the tallest tower in about twenty. Pacing guesses, not yet seen by David.
	 */
	speed: 9,
	accel: 3,
	/** Doors drawn at once (one building's, the pilot's floor; two for the moment the ride lands). */
	slots: 2,
	/**
	 * Per slot: the doors (two leaves, #529), and the indicator over them
	 * outside and inside the car (#571): its box and two characters, a quad each.
	 */
	trianglesPerSlot: 4 + 2 * 6
} as const;

/** One floor the lift stops at. */
export interface LiftStop {
	/** What its button says: the storey counted from 1 at the street, or R for the roof. */
	readonly label: string;
	/** The floor's top: where the pilot stands. */
	readonly y: number;
	/** The doors, on the lift shaft's face. */
	readonly door: ShutterDoor;
	/** Where the pilot rides and is set down, on plan: the car's middle; and which way they face, out. */
	readonly stand: XZ;
	readonly facing: number;
	/** The floor's ceiling over the car: the car's own height on this stop (#634). */
	readonly ceiling: number;
}

export interface Lift {
	/** The building's index. */
	readonly id: number;
	/** Street first, the roof last where there is a way out onto it. */
	readonly stops: readonly LiftStop[];
	/** The car on plan (#571): the shaft inside its walls, four corners round. The same on every stop. */
	readonly car: readonly [XZ, XZ, XZ, XZ];
}

/** Is this building tall enough for a lift? */
export function hasLift(b: Building): boolean {
	return b.parts.at(-1)!.y1 - b.parts[0]!.y0 >= LIFTS.from - 1e-6;
}

/**
 * The lift of building `id`, from its inside: a stop on every floor and on the
 * roof (where the stair comes out there), or null in a building too low or
 * with a single floor.
 */
export function liftFor(layout: CityLayout, inside: Interior): Lift | null {
	const b = layout.buildings[inside.id];
	if (!b || !hasLift(b) || inside.floors.length < 2) return null;
	// The core's frame, as interior.ts and roofs.ts take it: the stream's first draw.
	const { frame } = chooseFrame(b, seeded(interiorSeed(layout.seed, inside.id)));
	// The shaft's inner end (#533), facing +a onto the near landing.
	const face = STAIR_PLAN.shaft.a1;
	const m = (CORE.b0 + CORE.b1) / 2;
	const a = toWorld(frame, [face, m - LIFTS.width / 2]);
	const c = toWorld(frame, [face, m + LIFTS.width / 2]);
	const out = sub(toWorld(frame, [face + 1, m]), toWorld(frame, [face, m]));
	const mid = toWorld(frame, [face - LIFTS.stand, m]);
	const facing = Math.atan2(out[0], out[1]);
	const stop = (label: string, y: number, ceiling: number): LiftStop => ({
		label,
		y,
		door: { a, b: c, out, y0: y, y1: y + LIFTS.height },
		stand: mid,
		facing,
		ceiling
	});
	// Numbered up from the street, one a floor it stops at: over a double-height
	// lobby (#633) the floor above it is 2, not the storey it stands on.
	// The car's ceiling is the floor's, but never more than a storey up: in a
	// double-height lobby the car is a car, not the lobby's height.
	const stops = inside.floors.map((f, k) =>
		stop(String(k + 1), f.y, Math.min(f.ceiling, f.y + CAR_HEIGHT))
	);
	if (inside.roof) stops.push(stop('R', inside.roof.y, inside.roof.ceiling));
	const a0 = STAIR_PLAN.shaft.a0 + CORE_WALL,
		a1 = face - CORE_WALL,
		b0 = CORE.b0 + CORE_WALL,
		b1 = CORE.b1 - CORE_WALL;
	const car = [
		toWorld(frame, [a0, b0]),
		toWorld(frame, [a1, b0]),
		toWorld(frame, [a1, b1]),
		toWorld(frame, [a0, b1])
	] as const;
	return { id: inside.id, stops, car };
}

/** Is (x, z) on plan inside the lift's car (#571)? */
export function inCar(lift: Lift, x: number, z: number): boolean {
	// Convex, its corners in order: on the same side of every edge.
	let sign = 0;
	for (let i = 0; i < 4; i++) {
		const p = lift.car[i]!,
			q = lift.car[(i + 1) % 4]!;
		const c = (q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]);
		if (Math.abs(c) < 1e-9) continue;
		if (sign === 0) sign = Math.sign(c);
		else if (Math.sign(c) !== sign) return false;
	}
	return true;
}

/**
 * The stop whose car the pilot at (x, y, z) stands in (#571), or -1: the
 * buttons on its wall take the reticle only here, and only while the car is stopped.
 */
export function carStop(lift: Lift, x: number, y: number, z: number): number {
	if (!inCar(lift, x, z)) return -1;
	return lift.stops.findIndex((s) => Math.abs(s.y - y) <= LIFTS.level);
}

/** The stop nearest the pilot's feet at height `y`: the floor they are on, for the indicator (#571). */
export function floorAt(lift: Lift, y: number): number {
	let best = 0;
	lift.stops.forEach((s, i) => {
		if (Math.abs(s.y - y) < Math.abs(lift.stops[best]!.y - y)) best = i;
	});
	return best;
}

/** Metres on plan from (x, z) to the middle of a stop's doors. */
export function toDoors(stop: LiftStop, x: number, z: number): number {
	const { a, b } = stop.door;
	return Math.hypot((a[0] + b[0]) / 2 - x, (a[1] + b[1]) / 2 - z);
}

/** Where a ride puts the pilot: the stop's floor, in its car, facing out of the doors. */
export interface LiftWarp {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly facing: number;
}

export type RidePhase = 'idle' | 'shut' | 'travel' | 'dark' | 'light';

export interface RideFrame {
	readonly phase: RidePhase;
	/** 0 clear .. 1 black: the dip at the ride's end. */
	readonly fade: number;
	/** The stop whose doors are held shut (the one being left), or -1. */
	readonly shut: number;
	/** Once, at the bottom of the dip: put the pilot here. */
	readonly warp: LiftWarp | null;
	/** The stop the car is at or passing (#571), for the indicator over the doors; -1 when not riding. */
	readonly floor: number;
	/**
	 * In real time (#634): the car's floor, its height now, while it rides, and
	 * on the frame it lands, the floor picked; null otherwise, and always with
	 * `?liftride=off`. The pilot stands on it.
	 */
	readonly car: number | null;
	/** In real time (#634): every stop's doors held shut, the car between them. */
	readonly held: boolean;
}

export interface LiftRide {
	/** Ride `lift` from stop `from` to stop `to`. Ignored mid-ride or to the same floor. */
	go(lift: Lift, from: number, to: number): boolean;
	/** One frame of `dtMs`. */
	step(dtMs: number): RideFrame;
	/** Riding: the pilot stands still and the buttons take nothing. */
	readonly riding: boolean;
	/** Stop at once (the pilot back in the machine). */
	reset(): void;
}

const IDLE: RideFrame = {
	phase: 'idle',
	fade: 0,
	shut: -1,
	warp: null,
	floor: -1,
	car: null,
	held: false
};

/** Seconds the car travels from one stop to another `floors` apart: a floor at a time, never past LIFTS.travel. */
export function travelSeconds(floors: number): number {
	return Math.min(LIFTS.travel, Math.abs(floors) * LIFTS.perFloor);
}

/** Seconds the car takes to travel `metres` (#634): up to speed, on at it, and slowing to a stop. */
export function rideSeconds(metres: number): number {
	const d = Math.abs(metres);
	const { speed: v, accel: a } = LIFTS;
	// Too short a ride to reach full speed: halfway up to speed, halfway down.
	if (d <= (v * v) / a) return 2 * Math.sqrt(d / a);
	return (2 * v) / a + (d - (v * v) / a) / v;
}

/** Metres the car has gone `s` seconds into a ride of `metres` (signed, down negative), eased in and out. */
export function rideAt(metres: number, s: number): number {
	const d = Math.abs(metres);
	const a = LIFTS.accel;
	const T = rideSeconds(d);
	const t = Math.max(0, Math.min(T, s));
	const top = Math.min(LIFTS.speed, Math.sqrt(d * a));
	const up = top / a;
	let x: number;
	if (t <= up) x = 0.5 * a * t * t;
	else if (t <= T - up) x = 0.5 * a * up * up + top * (t - up);
	else x = d - 0.5 * a * (T - t) ** 2;
	if (t >= T) x = d;
	return Math.sign(metres) * x;
}

/**
 * The ride's beats: the doors close (`shut`), the car travels (`travel`), the
 * indicator stepping a floor at a time from the one left to the one picked,
 * then the screen goes to black (`dark`), the pilot is moved and it holds
 * black a moment, then it clears (`light`) on the new floor, where the doors
 * open as any lift's do with the pilot in the car.
 */
export function createLiftRide({ moving = true }: { moving?: boolean } = {}): LiftRide {
	return moving ? createCarRide() : createDipRide();
}

/**
 * In real time (#634): the doors close (`shut`), then the car travels
 * (`travel`), the pilot standing in it, from the floor left to the floor
 * picked, eased in and out; the box shows the stop nearest it. On the frame it
 * lands the ride is over, the car on the floor picked, and the doors there
 * open as any lift's do with the pilot in the car.
 */
function createCarRide(): LiftRide {
	let phase: RidePhase = 'idle';
	let t = 0;
	let lift: Lift | null = null;
	let from = -1;
	let to = -1;
	const reset = () => {
		phase = 'idle';
		t = 0;
		lift = null;
		from = to = -1;
	};
	return {
		get riding() {
			return phase !== 'idle';
		},
		go(l, a, b) {
			if (phase !== 'idle' || a === b || !l.stops[b] || !l.stops[a]) return false;
			phase = 'shut';
			t = 0;
			lift = l;
			from = a;
			to = b;
			return true;
		},
		step(dtMs) {
			if (phase === 'idle' || !lift) return IDLE;
			t += dtMs;
			const y0 = lift.stops[from]!.y,
				y1 = lift.stops[to]!.y;
			if (phase === 'shut' && t >= LIFTS.shut * 1000) {
				phase = 'travel';
				t -= LIFTS.shut * 1000;
			}
			if (phase === 'travel' && t >= rideSeconds(y1 - y0) * 1000) {
				reset();
				return { ...IDLE, car: y1 };
			}
			const car = phase === 'shut' ? y0 : y0 + rideAt(y1 - y0, t / 1000);
			const floor = phase === 'shut' ? from : floorAt(lift, car);
			return { phase, fade: 0, shut: from, warp: null, floor, car, held: true };
		},
		reset
	};
}

/** `?liftride=off` (#465): the car travels behind shut doors, the screen dips, and the pilot is moved. */
function createDipRide(): LiftRide {
	let phase: RidePhase = 'idle';
	let t = 0;
	let target: LiftStop | null = null;
	let from = -1;
	let to = -1;
	let warped = false;
	const ms = (s: number) => s * 1000;
	/**
	 * The stop the car shows `t` ms into its travel: each floor from the one
	 * left to the one picked an equal share of it, so the last shows a beat
	 * before the car arrives.
	 */
	const passing = (t: number) => {
		const n = Math.abs(to - from);
		const k = Math.min(n, Math.floor((t / ms(travelSeconds(n))) * (n + 1)));
		return from + Math.sign(to - from) * k;
	};
	return {
		get riding() {
			return phase !== 'idle';
		},
		go(lift, a, b) {
			if (phase !== 'idle' || a === b || !lift.stops[b] || !lift.stops[a]) return false;
			phase = 'shut';
			t = 0;
			target = lift.stops[b]!;
			from = a;
			to = b;
			warped = false;
			return true;
		},
		step(dtMs) {
			if (phase === 'idle') return IDLE;
			t += dtMs;
			if (phase === 'shut' && t >= ms(LIFTS.shut)) {
				phase = 'travel';
				t -= ms(LIFTS.shut);
			}
			const travel = ms(travelSeconds(to - from));
			if (phase === 'travel' && t >= travel) {
				phase = 'dark';
				t -= travel;
			}
			let warp: LiftWarp | null = null;
			if (phase === 'dark') {
				if (!warped && t >= ms(LIFTS.dark)) {
					warped = true;
					const s = target!;
					warp = { x: s.stand[0], y: s.y, z: s.stand[1], facing: s.facing };
				}
				if (t >= ms(LIFTS.dark + LIFTS.hold)) {
					phase = 'light';
					t -= ms(LIFTS.dark + LIFTS.hold);
				}
			}
			if (phase === 'light' && t >= ms(LIFTS.light)) {
				phase = 'idle';
				target = null;
				from = to = -1;
				return warp ? { ...IDLE, warp } : IDLE;
			}
			const fade =
				phase === 'shut' || phase === 'travel'
					? 0
					: phase === 'dark'
						? Math.min(1, t / ms(LIFTS.dark))
						: 1 - Math.min(1, t / ms(LIFTS.light));
			const floor = phase === 'shut' ? from : phase === 'travel' ? passing(t) : to;
			return {
				phase,
				fade,
				shut: phase === 'light' ? -1 : from,
				warp,
				floor,
				car: null,
				held: false
			};
		},
		reset() {
			phase = 'idle';
			t = 0;
			target = null;
			from = to = -1;
		}
	};
}
