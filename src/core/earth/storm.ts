/**
 * The sandstorm at the edge of the world (#2899; the design is #2734): the
 * Earth town's world ends in weather, not in a wall. Stub.
 */
import type { Drive } from '../drive';
import type { Pilot } from '../onfoot/pilot';

export const STORM = {
	/** Where the dust begins (m, land `outwards`). */
	from: 640,
	/** Nothing at all is seen from here on. */
	blind: 738,
	/** Nobody gets further than this. */
	turn: 760,
	/** Where the dust is drawn standing, from outside. */
	wall: 790,
	/** Facing within this of the town (radians) is facing it. */
	facing: Math.PI / 3,
	/** Someone backing out is set this much nearer the town (m). */
	back: 8,
	/** How far one sees where the dust begins, and where it is thickest (m). */
	sight: [500, 4]
} as const;

export interface StormTurn {
	readonly x: number;
	readonly z: number;
	readonly yaw: number;
}

export const stormDepth = (_x: number, _z: number): number => 0;
export const stormSight = (_x: number, _z: number): number => Infinity;
export const stormHides = (
	_a: { readonly x: number; readonly z: number },
	_b: { readonly x: number; readonly z: number }
): boolean => false;
export const stormTurn = (
	_at: { readonly x: number; readonly z: number },
	_facing: number
): StormTurn | null => null;
export const turnedPilot = (p: Pilot, _t: StormTurn): Pilot => p;
export const turnedDrive = (d: Drive, _t: StormTurn): Drive => d;
/** 0-1: how hard the wind blows. */
export const stormWind = (_x: number, _z: number): number => 0;
export const pickStorm = (_search: string): boolean => false;
