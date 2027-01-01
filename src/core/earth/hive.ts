/** The Invid hive in its crater (#4365). */
import type { Rect } from '../city/layout';
import type { WorldBox } from '../world/world';
import type { Patch } from './flowers';
import type { Mound } from './land';
import type { Spot } from './openGround';

export const HIVE = {
	/** From its middle to the foot of the crater's outer slope (m). */
	reach: 80,
	/** A shot or an engine this near its middle sets off the alarm (m). */
	hears: 130,
	/** With everybody further off than this (m) for `calmMs`, it settles. */
	away: 150,
	calmMs: 20_000
} as const;

/** A hive as the town's layout carries it. */
export interface Hive extends Spot {
	/** Which way its big mouth looks (radians, 0 = +z). */
	readonly turn: number;
	/** The ways through the rim (radians). */
	readonly gaps: readonly number[];
	/** What stands of it, for core/world/city. */
	readonly built: readonly WorldBox[];
}

/** What a run knows of it: who set it off, where and how long ago; null while it is calm. */
export interface HiveRun {
	readonly alarm: {
		readonly at: { readonly x: number; readonly y: number; readonly z: number };
		/** Since it was last set off, and since anybody was last near (ms). */
		readonly ms: number;
		readonly quietMs: number;
	} | null;
}

export interface LaidHive {
	readonly hive: Hive;
	readonly land: readonly Mound[];
	readonly flowers: readonly Patch[];
}

export const placeHive = (_seed: number, _off: readonly Rect[]): Spot | null => null;
