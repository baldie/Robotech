/**
 * What one Invid has its mind on, of what it sensed (#4059; the design is
 * tools/invid/swarm/colony-v2.md, sections 4 and 9, and it is written out in
 * tools/invid/swarm/colony.curiosity.md).
 *
 * One focus, and up to four things it has got used to: all on its own record, plain data,
 * by the ledger's count of ticks. It is handed `Sensed`s and never an `Occurrence`, so there
 * is nothing here of who did it or exactly where. It is no `Alert`: nothing here is a lead on
 * the player, and nothing that chases, aims or commands reads it.
 */
import type { Spot } from '../openGround';
import type { Sensed } from './evidence';

/** Starting values (colony-v2.md, section 9): to be tuned on development scenes, then pinned. In ticks, but where said. */
export const ATTENTION = {
	/** It keeps its mind on a thing at least this long, but for something `strong`. */
	dwell: 12,
	/** With nothing more of it for this long, it has forgotten it. */
	forget: 120,
	/** Quiet for this long, it is one time less used to a thing. */
	recover: 600,
	/** The same again within this of the last time is the same episode still. */
	episode: 60,
	/** Nearer than this (m), two rough spots are one place; and two directions within so many sixteenths. */
	near: 12,
	sectors: 1.5,
	/** How many things it is used to at once, and how many times over is as used to one as it gets. */
	most: 4,
	tired: 3,
	/** Another thing takes its mind off this one only by so much more (0..1)... */
	margin: 0.15,
	/** ...or by being as strong as this, at once. */
	strong: 0.7,
	/** Fainter than this, all in all, it is nothing to it. */
	least: 0.05,
	/** So much stronger than it is used to (0..1), a thing is new again. */
	louder: 0.3
} as const;

/** How a thing came to it, the first way there is: all it can tell of what kind it was. */
export type Family = 'seen' | 'felt' | 'heard' | 'shaken';
export type Where = Sensed['where'];

/** Something it has met before, and how used to it it is. */
export interface Known {
	readonly family: Family;
	readonly where: Where;
	/** When the last episode it has dealt with began: that one is not news again, however long it lasts. */
	readonly onset: number;
	/** When it last had any of it. */
	readonly last: number;
	/** Harmless episodes, up to `ATTENTION.tired`, as of `last`. */
	readonly count: number;
	/** The strongest it has been. */
	readonly peak: number;
}

/** What it may do about a thing, all of it within ../scout's own means (./curiosity). */
export const ACTS = ['carry on', 'glance', 'inspect', 'withdraw'] as const;
export type Act = (typeof ACTS)[number];

export interface Focus {
	readonly family: Family;
	readonly where: Where;
	/** As strong as it was when last sensed. */
	readonly salience: number;
	/** How new it is to it, 0 to 1. */
	readonly novel: number;
	/** When it began, by its age; when it took its mind; when it last had any of it. */
	readonly onset: number;
	readonly since: number;
	readonly last: number;
	/** How many times it has settled what to do about it, and what it has done already. */
	readonly asked: number;
	readonly tried: readonly Act[];
}

/** What it is doing about it. */
export interface Doing {
	readonly does: Exclude<Act, 'carry on'>;
	readonly since: number;
	/** Where it goes to do it. */
	readonly to?: Spot;
	/** The nearest it has been to that (m), and when. */
	readonly best?: number;
	readonly bestAt?: number;
	/** When it got there. */
	readonly there?: number;
}

/** Why it stopped: it was through; it could not get there; it had forgotten it; something else came first. */
export type Ended = 'done' | 'failed' | 'forgotten' | 'interrupted';

export interface Attention {
	readonly focus?: Focus;
	readonly doing?: Doing;
	readonly known: readonly Known[];
	/** What it had its mind on just before, till tick `until`: for a look from the one to the other. */
	readonly before?: { readonly where: Where; readonly until: number };
	/** How what it did last ended, and when: for whoever shows it. */
	readonly ended?: { readonly how: Ended; readonly at: number };
}

/** What one goes by: its own senses of ledger tick `tick`, and where it stands. */
export interface Noticing {
	readonly tick: number;
	readonly from: Spot;
	readonly senses: readonly Sensed[];
	/** An older path has it (its `alert` is up): what it senses now is that path's to answer. */
	readonly alerted: boolean;
}

/** `was` a tick on; undefined for one with nothing on its mind and used to nothing. */
export function notice(was: Attention | undefined, n: Noticing): Attention | undefined {
	void n;
	return was;
}

/** `was` with its focus over and dealt with: one more harmless time, or not harmless at all. */
export function settled(was: Attention, tick: number, harmless = true): Attention {
	void [tick, harmless];
	return was;
}
