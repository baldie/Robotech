/**
 * The sleepers in the walls of the Invid hive (#4502, Experimental `?alphahives=on`): a
 * Shock Trooper asleep in each pod round the foot of the chamber, behind a clear cover.
 */
import type { Box } from '../collision/proxy';
import type { Vec3 } from '../math';
import type { Spot } from './openGround';

/** One pod, flat on a plate of the chamber's wall. */
export interface Pod {
	/** The middle of its cover's foot-print on the wall. */
	readonly at: Vec3;
	/** Which way it looks: into the chamber (radians, 0 = +z). */
	readonly yaw: number;
	/** How far the wall it is on leans in over it (radians). */
	readonly lean: number;
	/** Where what was in it steps down to. */
	readonly out: Spot;
}

/** One pod's record; none until something has happened to it. */
export interface PodState {
	/** Rounds taken. */
	readonly hits: number;
	/** What is in it began to wake, at this clock (ms). */
	readonly stirs?: number;
	/** Its cover went, at this clock (ms). */
	readonly broke?: number;
	/** ...and what was in it came out alive. Broken without: it died in there. */
	readonly freed?: true;
}
export type PodStates = Readonly<Record<number, PodState>>;

/** What the pods did this step, and where. */
export interface PodsTold {
	readonly cracked?: readonly Vec3[];
	readonly stirs?: readonly Vec3[];
	readonly shattered?: readonly Vec3[];
}

/** One on its way out of its pod. */
export interface Hatch {
	readonly pod: number;
	readonly ms: number;
}

export const PODS = {
	/** Hits to break one. */
	hits: 3,
	/** From the wall to the crown of its cover (m). */
	proud: 1.6,
	/** It stirs this long before it breaks out (ms). */
	stirMs: 1500,
	/** Two never break out nearer one another than this (ms). */
	apartMs: 6000,
	/** In one raid, no more of them wake than this. */
	most: 6
} as const;

export const podsOf = (chamber: Box): Pod[] => (void chamber, []);
