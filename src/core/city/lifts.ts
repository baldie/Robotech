/**
 * Lifts in the tall buildings (#465). David: "elevators in the taller
 * buildings". A pilot on foot walks up to the lift doors in the lobby, they
 * open, a panel offers every floor and the roof, one press picks one: the
 * doors close, the screen dips to black, and the pilot is standing in front
 * of the same doors on the floor they picked, facing out as they open.
 *
 * Which buildings: those tall enough for a roof exit (#409), ROOF_ACCESS_FROM
 * (28 m) and up. Where: in a shaft of its own at the open stair's near end
 * (#533), its doors onto the stair's near landing, on every floor the stair
 * serves and inside the headhouse on the roof where the stair comes out there.
 * The landing is floor on every storey and opens onto the spine, so the doors
 * are always reachable and the pilot always has floor to step out onto.
 * Nothing is cut in the shaft: the doors are #420's shutters, drawn just proud
 * of its face, with the lit car painted behind them (render/city/liftView).
 *
 * Engine-free: the doors' places here, the ride's beats in `createLiftRide`.
 */
import { seeded } from '../breach/random';
import type { Building, CityLayout } from './layout';
import type { Interior } from './interior';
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
	width: 0.86,
	/** Its head over the floor: the stair door's. */
	height: 2.2,
	/** Where the pilot stands to ride, and steps out: this far out from the doors (m). */
	stand: 0.9,
	/** Nearer than this (m on plan) at the doors' level, they open: the call. */
	open: 2.2,
	/** Farther, they close behind. */
	close: 3,
	/** Within this (m on plan), the floor panel shows. */
	panel: 2.2,
	/** Metres between the pilot's feet and the doors' sill: more, and it is another floor's. */
	level: 1.5,
	/** Seconds: the doors close, the screen goes to black, then comes back with the doors opening. */
	shut: 0.5,
	dark: 0.35,
	hold: 0.25,
	light: 0.4,
	/** Doors drawn at once (one building's, the pilot's floor; two for the moment the ride lands). */
	slots: 2,
	/** Per slot: the doors (two leaves, #529), the car behind them and the lamp over them (a quad each). */
	trianglesPerSlot: 8
} as const;

/** One floor the lift stops at. */
export interface LiftStop {
	/** What its button says: the storey counted from 1 at the street, or R for the roof. */
	readonly label: string;
	/** The floor's top: where the pilot stands. */
	readonly y: number;
	/** The doors, on the lift shaft's face. */
	readonly door: ShutterDoor;
	/** Where the pilot stands to ride and comes out, on plan, and which way they face coming out. */
	readonly stand: XZ;
	readonly facing: number;
}

export interface Lift {
	/** The building's index. */
	readonly id: number;
	/** Street first, the roof last where there is a way out onto it. */
	readonly stops: readonly LiftStop[];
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
	const mid = toWorld(frame, [face + LIFTS.stand, m]);
	const facing = Math.atan2(out[0], out[1]);
	const stop = (label: string, y: number): LiftStop => ({
		label,
		y,
		door: { a, b: c, out, y0: y, y1: y + LIFTS.height },
		stand: mid,
		facing
	});
	const stops = inside.floors.map((f) => stop(String(f.level + 1), f.y));
	if (inside.roof) stops.push(stop('R', inside.roof.y));
	return { id: inside.id, stops };
}

/** Metres on plan from (x, z) to the middle of a stop's doors. */
export function toDoors(stop: LiftStop, x: number, z: number): number {
	const { a, b } = stop.door;
	return Math.hypot((a[0] + b[0]) / 2 - x, (a[1] + b[1]) / 2 - z);
}

/** The stop the pilot at (x, y, z) stands at, close enough to ride from, or -1. */
export function stopAt(lift: Lift, x: number, y: number, z: number, reach: number): number {
	let best = -1;
	let bestD = reach;
	lift.stops.forEach((s, i) => {
		if (Math.abs(s.y - y) > LIFTS.level) return;
		const d = toDoors(s, x, z);
		if (d <= bestD) {
			best = i;
			bestD = d;
		}
	});
	return best;
}

/** Where a ride puts the pilot: the stop's floor, in front of its doors, facing out. */
export interface LiftWarp {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly facing: number;
}

export type RidePhase = 'idle' | 'shut' | 'dark' | 'light';

export interface RideFrame {
	readonly phase: RidePhase;
	/** 0 clear .. 1 black: the dip over the ride. */
	readonly fade: number;
	/** The stop whose doors are held shut (the one being left), or -1. */
	readonly shut: number;
	/** Once, at the bottom of the dip: put the pilot here. */
	readonly warp: LiftWarp | null;
}

export interface LiftRide {
	/** Ride `lift` from stop `from` to stop `to`. Ignored mid-ride or to the same floor. */
	go(lift: Lift, from: number, to: number): boolean;
	/** One frame of `dtMs`. */
	step(dtMs: number): RideFrame;
	/** Riding: the pilot stands still and the panel is put away. */
	readonly riding: boolean;
	/** Stop at once (the pilot back in the machine). */
	reset(): void;
}

const IDLE: RideFrame = { phase: 'idle', fade: 0, shut: -1, warp: null };

/**
 * The ride's beats: the doors close (`shut`), the screen goes to black
 * (`dark`), the pilot is moved and it holds black a moment, then it clears
 * (`light`) on the new floor, where the doors open as any lift's do with the
 * pilot in front of them.
 */
export function createLiftRide(): LiftRide {
	let phase: RidePhase = 'idle';
	let t = 0;
	let target: LiftStop | null = null;
	let leaving = -1;
	let warped = false;
	const ms = (s: number) => s * 1000;
	return {
		get riding() {
			return phase !== 'idle';
		},
		go(lift, from, to) {
			if (phase !== 'idle' || from === to || !lift.stops[to] || !lift.stops[from]) return false;
			phase = 'shut';
			t = 0;
			target = lift.stops[to]!;
			leaving = from;
			warped = false;
			return true;
		},
		step(dtMs) {
			if (phase === 'idle') return IDLE;
			t += dtMs;
			if (phase === 'shut' && t >= ms(LIFTS.shut)) {
				phase = 'dark';
				t -= ms(LIFTS.shut);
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
				leaving = -1;
				return warp ? { ...IDLE, warp } : IDLE;
			}
			const fade =
				phase === 'shut'
					? 0
					: phase === 'dark'
						? Math.min(1, t / ms(LIFTS.dark))
						: 1 - Math.min(1, t / ms(LIFTS.light));
			return { phase, fade, shut: phase === 'light' ? -1 : leaving, warp };
		},
		reset() {
			phase = 'idle';
			t = 0;
			target = null;
			leaving = -1;
		}
	};
}
