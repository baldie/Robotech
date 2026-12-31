/**
 * What happens in the Earth town that its Invid could notice, as plain data (#4052;
 * the design is tools/invid/swarm/colony-v2.md, sections 2 and 9). The tick contract
 * and the cue registry are written out in tools/invid/swarm/colony.md.
 *
 * Two halves, kept apart by type:
 *
 * - An `Occurrence` is the world's side: a thing that happened, with its id and what
 *   it was that did it. Only the ledger (./ledger) and an evaluator read one.
 * - A `Sensed` is one Invid's side: that something was heard, seen or felt about there,
 *   and how strongly. No id, no source, no cause, nobody's name and no exact spot.
 *
 * Tools only: no run has any of it unless its rules hold a `Colony` (./index).
 * Engine-free. No clock but the ledger's own count of ticks, and nothing random.
 */
import type { Vec3 } from '../../math';

/**
 * Who reports an occurrence. Its place here is its slot, the second part of an id:
 * add at the end, never between. `script` is a tool's own (tools/invid/swarm/colony.inject).
 */
export const SOURCES = [
	'weapon',
	'impact',
	'blast',
	'collapse',
	'trail',
	'life',
	'script'
] as const;
export type Source = (typeof SOURCES)[number];

/**
 * How a thing reaches an Invid. `flash` is light, gone at once; `sight` is something
 * to look at, for as long as it lasts; `pulse` is Protoculture at work; `shake` is the ground.
 */
export const CHANNELS = ['sight', 'flash', 'pulse', 'sound', 'shake'] as const;
export type Channel = (typeof CHANNELS)[number];

/**
 * What a sense of theirs can tell apart in a `pulse` or a `sound` (#4058): a gun going off,
 * raw Protoculture out of a cell, a torn Flower of Life. A filter's (./senses), and in no `Sensed`.
 */
export type Nature = 'shot' | 'cell' | 'plant';

/** How strong it is on top of it (0..1), and how far off it is nothing (m). */
export interface Payload {
	readonly strength: number;
	readonly reach: number;
	/** Absent: for a pulse an engine running, for a sound any noise but a gun. */
	readonly of?: Nature;
}

/** What there is to sense of an occurrence: all that ./project is ever handed of one. */
export interface Cue {
	readonly at: Vec3;
	/** How far it spreads round `at` (m): a patch of dust, a fallen wall. 0: a spot. */
	readonly radius: number;
	readonly channels: Readonly<Partial<Record<Channel, Payload>>>;
	/** Ticks its `sight` stays after the tick it happened; the rest is over at once. 0: all of it is. */
	readonly life: number;
	/** The channels a path from before this one has already told them of, that same tick. */
	readonly echo: readonly Channel[];
}

/** One producer's report. What it leaves out is none, or no. */
export interface Fact {
	readonly source: Source;
	/**
	 * The physical thing, the same from whoever reports it: `pane:<id>`, `car:<id>` (./blasts).
	 * Two facts of one key in one tick are one occurrence, and a key whose patch is
	 * still there renews that patch: it is the same episode.
	 */
	readonly key: string;
	readonly at: Vec3;
	readonly radius?: number;
	readonly channels: Cue['channels'];
	readonly life?: number;
	readonly echo?: readonly Channel[];
	/** It can hurt: kept before all that cannot, when there is no room. */
	readonly danger?: true;
	/** Ticks from now it happens: glass that goes a moment after the hit. */
	readonly delay?: number;
	/** The Invid that did it, which is not told of its own doing. */
	readonly by?: number;
}

/** The tick it was reported, its source's slot, and its place among that slot's, by key. */
export type OccurrenceId = readonly [tick: number, slot: number, ordinal: number];

/** One thing that happened, on the world's side. */
export interface Occurrence {
	readonly id: OccurrenceId;
	readonly source: Source;
	readonly key: string;
	/** The tick it happens. */
	readonly onset: number;
	readonly danger: boolean;
	readonly by?: number;
	readonly cue: Cue;
}

/** Something that stays to be seen for its `life` after the tick it was last reported. It never moves. */
export interface Patch extends Occurrence {
	readonly renewed: number;
}

/** The ledger as a run holds it. Bounded, and plain through JSON. */
export interface ColonyRun {
	/** Ticks the world has moved with it on: a held step is none. */
	readonly tick: number;
	/** What happened in tick `tick`, by id. The next one replaces it. */
	readonly sealed: readonly Occurrence[];
	/** Reported, and yet to happen. */
	readonly waiting: readonly Occurrence[];
	readonly patches: readonly Patch[];
	/** How many there was no room for so far, by source. */
	readonly dropped: Readonly<Partial<Record<Source, number>>>;
}

/** Starting values (colony-v2.md, section 9): to be tuned on development scenes, then pinned. */
export const LIMITS = {
	/** Occurrences held at once: those of this tick and those yet to happen. */
	pending: 64,
	patches: 16
} as const;

/** What one Invid made of one occurrence, however many ways it came. */
export interface Sensed {
	/** The ways it came, in `CHANNELS`' order. */
	readonly by: readonly Channel[];
	/** About where: a rough spot for what was seen or felt as Protoculture, a rough direction for the rest. */
	readonly where:
		| { readonly kind: 'patch'; readonly x: number; readonly z: number; readonly radius: number }
		/** Which sixteenth of the way round (0 is +z, 4 is +x), on the map and not by how it faces. */
		| { readonly kind: 'way'; readonly sector: number };
	/** 0..1 in hundredths, the strongest of the ways it came. */
	readonly salience: number;
	/** Ticks since it happened. */
	readonly age: number;
	/** An older path has already answered this one: show it, but alert nobody again. */
	readonly echo?: true;
}
