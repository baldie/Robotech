/**
 * The garages of the Earth town (#2902; the design is #2746): a few small
 * lock-ups by its streets, shut. Lose the Cyclone while you are off it and one
 * of them opens, the furthest from the wreck, with the run's one spare inside.
 *
 * David: "If it's destroyed... maybe a garage door opens up in the city with a
 * spare." And: "maybe just 1 spare could suffice per run. I'll have to see how
 * it feels through play."
 *
 * They stand clear of every house, so none is ever under one that comes down,
 * and are laid after everything else with nothing drawn at random, so nothing
 * else in the town moves. What the run does with them is ./garageStep's.
 *
 * Engine-free. Every number is Scout's pick or the builder's guess
 * (taste:pacing), to change by playing it.
 */
import type { Prop, Rect, Street } from '../city/layout';
import { box, type Box } from '../collision/proxy';
import type { Vec3 } from '../math';
import type { WorldBox } from '../world/world';
import type { Mound } from './land';

export const GARAGE = {
	/** Spare Cyclones a run (David: one, for now). No more than there are garages. */
	spares: 1,
	/** What a spare has in its tank, in ticks: next to nothing (Scout). A run starts with 3.5. */
	tank: 1,
	/** From the wreck blowing to the door starting up, and how long it takes to roll up (ms). */
	waitMs: 1500,
	doorMs: 4000,
	/** A house coming down takes a Cyclone left this near its walls (m), this long after it starts to (ms). */
	crush: 3,
	crushMs: 1500,
	/** How many stand in the town. */
	count: 4,
	/** A garage, outside (m): across its door, front to back, up; and its walls. */
	wide: 4,
	deep: 6,
	tall: 3,
	wall: 0.2,
	/** Its door is this high, and as wide as there is room for between the walls (m). */
	door: 2.5,
	/** Its front stands this far back from the pavement (m), with this much kept clear before the door. */
	back: 0.3,
	apron: 8,
	/** No house stands nearer than this (m), nor any tree or heap than the next. */
	houses: 5,
	things: 1.5,
	/** A street light this near could have fallen across the door (m). */
	lamps: 10,
	/** Nor does one stand this near where the pilot starts (m). */
	start: 25
} as const;

export type GarageTuning = Pick<
	typeof GARAGE,
	'waitMs' | 'doorMs' | 'crush' | 'crushMs' | 'tank'
> & { readonly spares: number };

/** One garage: its middle on plan, and the way its door faces (radians, 0 = +z), square to the streets. */
export interface Garage {
	readonly x: number;
	readonly z: number;
	readonly yaw: number;
}

/** (x, z) in `g`'s own frame, `out` of its door and `right` across it, on the plan. */
function from(g: Garage, right: number, out: number): { x: number; z: number } {
	// Square to the streets: whole numbers, so no wall is a hair out of true.
	const [s, c] = [Math.round(Math.sin(g.yaw)), Math.round(Math.cos(g.yaw))];
	return { x: g.x + s * out + c * right, z: g.z + c * out - s * right };
}

/** A rect of `g`'s own frame on the plan: `right` and `out` from and to. */
function rectFrom(g: Garage, right: readonly [number, number], out: readonly [number, number]) {
	const a = from(g, right[0], out[0]);
	const b = from(g, right[1], out[1]);
	return {
		x0: Math.min(a.x, b.x),
		x1: Math.max(a.x, b.x),
		z0: Math.min(a.z, b.z),
		z1: Math.max(a.z, b.z)
	};
}

const HALF = { wide: GARAGE.wide / 2, deep: GARAGE.deep / 2 };

/** What `g` stands on. */
export const garagePlan = (g: Garage): Rect =>
	rectFrom(g, [-HALF.wide, HALF.wide], [-HALF.deep, HALF.deep]);

/** ...and what is kept clear before its door. */
export const garageApron = (g: Garage): Rect =>
	rectFrom(g, [-HALF.wide, HALF.wide], [HALF.deep, HALF.deep + GARAGE.apron]);

/** Where one walks to, to stand before its door. */
export const garageFront = (g: Garage, off = 3) => from(g, 0, HALF.deep + off);

/** Whether (x, z) is in a garage of `garages` or before its door, by `by` m. */
export const atGarage = (
	garages: readonly Garage[] | undefined,
	x: number,
	z: number,
	by = 0
): boolean =>
	!!garages?.some((g) => within(garagePlan(g), x, z, by) || within(garageApron(g), x, z, by));

export const within = (r: Rect, x: number, z: number, by: number) =>
	x > r.x0 - by && x < r.x1 + by && z > r.z0 - by && z < r.z1 + by;

/** What the garages are laid clear of. */
export interface GarageTown {
	readonly streets: readonly Street[];
	/** Each street's road and pavements. */
	readonly roads: readonly Rect[];
	readonly houses: readonly Rect[];
	readonly props: readonly Prop[];
	readonly land: readonly Mound[];
	readonly pavement: number;
	readonly start: { readonly x: number; readonly z: number };
}

/** The town's garages: of everywhere one could front a street, the few that stand furthest apart. */
/** Stub. */
export function layGarages(_town: GarageTown): Garage[] {
	return [];
}

/** A garage's walls and roof, and its door, shut. */
/** Stub. */
export function garageBoxes(_g: Garage): { shell: Box[]; door: Box } {
	return { shell: [], door: box({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }) };
}

/** One that has opened: which, and the run's clock (ms) as its door started up. */
export interface Opened {
	readonly garage: number;
	readonly atMs: number;
}

/** The garages this run (#2902). */
export interface Garages {
	/** Spares still behind a shut door. */
	readonly spares: number;
	/** Those that have opened, in order; they stay open. */
	readonly open: readonly Opened[];
}

export const shutGarages = (t: GarageTuning = GARAGE): Garages => ({ spares: t.spares, open: [] });

/** How far up an opened one's door is at `clock`: 0 shut, 1 open. */
export function doorUp(o: Opened, clock: number, t: GarageTuning = GARAGE): number {
	return Math.min(1, Math.max(0, (clock - o.atMs) / t.doorMs));
}

/** The garage that opens for a Cyclone lost at `wreck`: the furthest from it still shut. Null with none. */
export function garageFor(
	at: readonly Garage[],
	wreck: { readonly x: number; readonly z: number },
	open: readonly Opened[] = []
): number | null {
	const off = (k: number) => Math.hypot(at[k]!.x - wreck.x, at[k]!.z - wreck.z);
	const shut = at.map((_, k) => k).filter((k) => !open.some((o) => o.garage === k));
	return shut.length ? shut.reduce((a, b) => (off(b) > off(a) ? b : a)) : null;
}

/** Where a spare stands in `g`: in the middle, its nose to the door. */
export const spareSpot = (g: Garage): Vec3 & { heading: number } => ({
	x: g.x,
	y: 0,
	z: g.z,
	heading: g.yaw
});

/**
 * Stands the doors of a world's garages where a run has them: solid until one is
 * all the way up, then out of the way, under the ground. Boxes are moved in
 * place, as a fallen house's are (core/city/ruin `sinkBoxes`): runs share a world.
 */
/** Stub. */
export function garageDoors(_boxes: readonly WorldBox[]) {
	return (_run: Garages | undefined, _clock: number): void => undefined;
}
