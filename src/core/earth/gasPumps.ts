/**
 * The gas stations' pumps on Earth (#4019, Experimental `?gaspumps=on`): shoot
 * one and it goes up as a mine does, the other follows, and the station comes
 * down on whatever is under its roof.
 *
 * With them on, a station stands whole (./gasStation) until it blows. David,
 * 2026-12-31: "the gas station shouldn't already look broken though, otherwise
 * its not clear to the player that it an still be destroyed".
 *
 * Only what the pilot does sets one off. What it does to a run is ./gasPumpStep's.
 *
 * Engine-free, nothing random. Every number is a guess (taste:pacing), not yet seen by David.
 */
import type { Placement } from '../city/dressing';
import type { Box } from '../collision/proxy';

export const GAS_PUMPS = {
	/** Rounds to set one off, whichever of the pilot's guns they are from. */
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
}

/** The pumps this run, by `pumpId`. */
export type Pumps = Readonly<Record<number, PumpState>>;

/** What the pumps did this step. */
export interface PumpsTold {
	/** Those that went up, by `pumpId`; `RunStep.mines` has where. */
	readonly blew?: readonly number[];
	/** The buildings their last one brings down. */
	readonly fells?: readonly number[];
	/** Stations (by their place in the rules) that came down some other way, their pumps with them. */
	readonly buried?: readonly number[];
}

/** No station has more pumps than this. */
const PER_STATION = 10;
export const pumpId = (station: number, pump: number): number => station * PER_STATION + pump;
export const pumpOf = (id: number) => ({
	station: Math.floor(id / PER_STATION),
	pump: id % PER_STATION
});

/** `?gaspumps=on` (#4019, Experimental): off, today's wrecked stations, which nothing sets off. A `sim` switch. */
export const pickGasPumps = (search: string): boolean =>
	new URLSearchParams(search).get('gaspumps')?.trim().toLowerCase() === 'on';
