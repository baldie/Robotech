/**
 * The birds on the Earth town's roofs (#3239): a few small flocks that burst
 * off the roof or the tree they sit on when something comes through, wheel
 * round once, and settle further away. A running Cyclone, a shot, a blast and
 * an Invid passing close send them up; somebody walking does not. So the empty
 * town answers to you, says how loud you just were, and now and then says where
 * something else is moving. The Invid take no notice of them.
 *
 * Invented set dressing (Canon.md has no page on Earth's wildlife), and never
 * aboard the SDF-1: David saved birds for Earth.
 *
 * Here is where they may sit, what one flock is, and the way it flies. A flock
 * is a record of the perch it sits on or is bound for and when it went up, so
 * where it is now is a question of the run's clock, and nothing is stepped while
 * nobody scares it. What scares them in a run is ./birdStep's. Each bird of a
 * flock is the picture's own (render/city/birdView).
 *
 * Engine-free, on a random stream of its own, so nothing else in the town moves.
 * Every number is the builder's guess (taste:pacing), not yet seen by David.
 */
import type { CitySim } from '../city/simCity';
import type { Vec3 } from '../math';

export const BIRDS = {
	/** How many flocks, and how many places there are for them to sit. */
	flocks: 5,
	perches: 18,
	/** A flock goes up for a running Cyclone this near on the plan (m), and for an Invid. */
	engine: 40,
	invid: 16,
	/** ...for a shot fired this near, or one that lands this near (m). */
	shot: 60,
	hit: 18,
	/** ...and for anything that blows up, or a house coming down (m). */
	bang: 110,
	/** It settles at least this far from whatever scared it, where it can (m). */
	clear: 60,
	/** It wheels round a ring this wide (m, half across), this high over the higher of its two perches, at this speed (m/s). */
	ring: 18,
	lift: 15,
	speed: 15
} as const;

export type BirdTuning = { readonly [K in keyof typeof BIRDS]: number };

type Spot = { readonly x: number; readonly z: number };

/** Somewhere a flock may sit: the middle of a line of birds along a roof's edge, or the very top of a tree's round crown. */
export interface Perch extends Vec3 {
	readonly kind: 'roof' | 'tree';
	/** The house it is on, by its place among the town's; or the tree, by its id in the street. */
	readonly of: number;
	/** The way it looks out (radians, 0 = +z), and how far the line runs each way, square to that, or how far they sit round a tree's top (m). */
	readonly yaw: number;
	readonly half: number;
}

/** One flock. */
export interface Flock {
	/** The perch it sits on, or is flying to. */
	readonly at: number;
	/** The perch it last left, and the run's clock (ms) as it did. Absent: it has never been up. */
	readonly from?: number;
	readonly upAt?: number;
}

/** Something that sends up every flock within `reach` m of it on the plan. */
export interface Scare extends Spot {
	readonly reach: number;
}

/** A tree tall enough to sit in: its highest point, and its size. */
export interface TallTree extends Vec3 {
	readonly id: number;
	readonly scale: number;
}

// Typed stubs (#3239): the tests come first. The code is the next commit's.
export const crownDrop = (r: number): number => 0 * r;
export const townTrees = (sim: CitySim): TallTree[] => (void sim, []);
export const birdPerches = (sim: CitySim): Perch[] => (void sim, []);
export const flocksAtStart = (perches: readonly Perch[], t: BirdTuning = BIRDS): Flock[] => (
	void [perches, t],
	[]
);
export const flightMs = (a: Spot, b: Spot, t: BirdTuning = BIRDS): number => (void [a, b, t], 0);
export const aloft = (
	f: Flock,
	perches: readonly Perch[],
	clock: number,
	t: BirdTuning = BIRDS
): { readonly ms: number; readonly of: number } | null => (void [f, perches, clock, t], null);
export const flightAt = (a: Vec3, b: Vec3, share: number, t: BirdTuning = BIRDS): Vec3 => (
	void [b, share, t],
	{ x: a.x, y: a.y, z: a.z }
);
export const stepFlocks = (
	flocks: readonly Flock[],
	perches: readonly Perch[],
	scares: readonly Scare[],
	gone: (p: Perch) => boolean,
	clock: number,
	t: BirdTuning = BIRDS
): readonly Flock[] => (void [perches, scares, gone, clock, t], flocks);
export const pickBirds = (search: string): boolean => (void search, false);
