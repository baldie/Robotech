/**
 * The gas stations' pumps on Earth (#4019, for everyone since #4345): shoot
 * one and it goes up as a mine does, the other follows, and the station comes
 * down on whatever is under its roof.
 *
 * With them on, a station stands whole (./gasStation) until it blows. David,
 * 2026-12-31: "the gas station shouldn't already look broken though, otherwise
 * its not clear to the player that it an still be destroyed".
 *
 * The pilot's fire and the Invid's both set one off, by one set of numbers (David,
 * #4345). What it does to a run is ./gasPumpStep's.
 *
 * Engine-free, nothing random. Every number is a guess (taste:pacing), not yet seen by David.
 */
import type { Placement } from '../city/dressing';
import type { Box } from '../collision/proxy';

export const GAS_PUMPS = {
	/** Hits to set one off: a round, a laser, a disc, or a step under an Enforcer's beam. */
	hits: 4,
	/** A round this near one (m) is on it. */
	pad: 0.12,
	/** A blast this near one's middle (m) sets it off, this much later (ms). */
	near: 5,
	fuseMs: 150,
	/** The station's other one goes this long after the first (ms). */
	followMs: 700,
	/** The blast is centred this far over its foot (m). */
	up: 1
} as const;
export type GasPumpTuning = { readonly [K in keyof typeof GAS_PUMPS]: number };

/** One pump of a station: the prop, and what of it a round lands on. */
export interface GasPump {
	readonly prop: Placement;
	readonly box: Box;
}

/** A gas station whose pumps blow. */
export interface GasStation {
	readonly building: number;
	readonly pumps: readonly GasPump[];
	/** All that stands on its ground, pumps too: buried when it comes down. */
	readonly props: readonly Placement[];
}

/** One pump's record; none until something has happened to it. */
export interface PumpState {
	/** Rounds taken. */
	readonly hits: number;
	/** It is going up, at this clock (ms). */
	readonly goesAt?: number;
	/** It has gone: blown, or buried with its station. */
	readonly gone?: true;
	/** Its station has come down on where it stood, blown or not (#4411). */
	readonly buried?: true;
}

/** The pumps this run, by `pumpId`. */
export type Pumps = Readonly<Record<number, PumpState>>;

/** What the pumps did this step. */
export interface PumpsTold {
	/** Those that went up, by `pumpId`; `RunStep.mines` has where. */
	readonly blew?: readonly number[];
	/** The buildings their last one brings down. */
	readonly fells?: readonly number[];
	/** Stations (by their place in the rules) that came down, whatever did it: all on their ground goes with them. */
	readonly buried?: readonly number[];
}

/** No station has more pumps than this. */
const PER_STATION = 10;
export const pumpId = (station: number, pump: number): number => station * PER_STATION + pump;
export const pumpOf = (id: number) => ({
	station: Math.floor(id / PER_STATION),
	pump: id % PER_STATION
});

/**
 * Whether the gas stations stand whole, and blow (#4019): standard (#4345).
 * `?gaspumps=off` is the debug kill switch, `sim`: the wrecked stations (#3405), which
 * nothing sets off. Kept until a real phone has been timed.
 */
export function pickGasPumps(search: string): boolean {
	const raw = new URLSearchParams(search).get('gaspumps')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
