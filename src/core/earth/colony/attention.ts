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
import type { Shown } from './company';
import type { Channel, Sensed } from './evidence';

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

/** How a thing came to it, the first way there is: all it can tell of what kind it was. `shown`: it only saw another at it (./company). */
export type Family = 'seen' | 'felt' | 'heard' | 'shaken' | 'shown';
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
	/** What others it sees have plainly noticed (./company). */
	readonly shown?: readonly Shown[];
	/** An older path has it (its `alert` is up): what it senses now is that path's to answer. */
	readonly alerted: boolean;
}

const FAMILY: Readonly<Record<Channel, Family>> = {
	sight: 'seen',
	flash: 'seen',
	pulse: 'felt',
	sound: 'heard',
	shake: 'shaken'
};
const TURN = 2 * Math.PI;
const SECTORS = 16;
const NOWHERE: Spot = { x: 0, z: 0 };

/** Which way `where` is from `from`, radians on the map, -π to π. */
export function bearingTo(from: Spot, where: Where): number {
	const a =
		where.kind === 'way'
			? (where.sector / SECTORS) * TURN
			: Math.atan2(where.x - from.x, where.z - from.z);
	return Math.atan2(Math.sin(a), Math.cos(a));
}

/** Whether two rough places, as one at `from` has them, could be the same. */
function near(a: Where, b: Where, from: Spot): boolean {
	if (a.kind === 'patch' && b.kind === 'patch')
		return Math.hypot(a.x - b.x, a.z - b.z) < ATTENTION.near;
	const off = bearingTo(from, a) - bearingTo(from, b);
	const round = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
	return round <= (ATTENTION.sectors / SECTORS) * TURN;
}

type Thing = Pick<Known, 'family' | 'where' | 'onset'>;
/**
 * Whether `b` is `a` over again: about the same place, and of one kind or of one moment (heard that
 * way, then seen there). That another looks at a place it knows of itself is nothing new to it.
 */
const same = (a: Thing, b: Thing, from: Spot): boolean =>
	(a.family === b.family || a.onset === b.onset || b.family === 'shown') &&
	near(a.where, b.where, from);

/** How used to `k` it is at `tick`: quiet wears it off, and what goes on without a break is no quiet. */
function usedTo({ count, last }: Known, tick: number): number {
	const quiet = tick - last;
	return quiet <= ATTENTION.episode ? count : Math.max(0, count - quiet / ATTENTION.recover);
}

/** `known` with `k` in place of `was`, the one it is least used to and had longest ago put out if it is one too many. */
function withKnown(known: readonly Known[], was: Known | undefined, k: Known, tick: number) {
	const all = was ? known.map((o) => (o === was ? k : o)) : [...known, k];
	if (all.length <= ATTENTION.most) return all;
	const least = all.reduce((a, b) =>
		(usedTo(b, tick) - usedTo(a, tick) || b.last - a.last) < 0 ? b : a
	);
	return all.filter((o) => o !== least);
}

/** `known` with the episode `f` over: once more to no harm, or `harmful`, or only `answered`, which is neither. */
function met(
	known: readonly Known[],
	f: Thing & { readonly salience: number; readonly last: number },
	how: 'harmless' | 'harmful' | 'answered',
	from: Spot,
	tick: number
): readonly Known[] {
	const was = known.find((k) => same(k, f, from));
	const used = was ? usedTo(was, f.last) : 0;
	const { harmless, harmful, answered } = {
		harmless: Math.min(ATTENTION.tired, used + 1),
		harmful: 0,
		answered: used
	};
	const k: Known = {
		// What it once had by its own senses it goes on knowing so.
		...(was && f.family === 'shown' ? was : { family: f.family, where: f.where }),
		onset: Math.max(f.onset, was?.onset ?? -Infinity),
		last: Math.max(f.last, was?.last ?? -Infinity),
		count: { harmless, harmful, answered }[how],
		peak: Math.max(f.salience, was?.peak ?? 0)
	};
	return withKnown(known, was, k, tick);
}

/** The record of what is not nothing in it; undefined when all is. */
function made(a: { -readonly [K in keyof Attention]: Attention[K] | undefined }) {
	const { focus, doing, before, ended, known = [] } = a;
	if (!focus && !before && !ended && !known.length) return undefined;
	return {
		known,
		...(focus ? { focus } : {}),
		...(focus && doing ? { doing } : {}),
		...(before ? { before } : {}),
		...(ended ? { ended } : {})
	} satisfies Attention;
}

/** `was` a tick on; undefined for one with nothing on its mind and used to nothing. */
export function notice(
	was: Attention | undefined,
	{ tick, from, senses, shown = [], alerted }: Noticing
): Attention | undefined {
	if (!was && !senses.length && !shown.length) return undefined;
	const { forget, recover, episode, dwell, margin, strong, least, louder, tired } = ATTENTION;
	let { focus, doing, before, ended } = was ?? {};
	let known: readonly Known[] = (was?.known ?? []).filter(
		(k) => tick - k.last <= recover || usedTo(k, tick) > 0
	);
	if (before && before.until <= tick) before = undefined;
	if (ended && tick - ended.at > forget) ended = undefined;
	if (alerted) {
		if (focus) known = met(known, focus, 'harmful', from, tick);
		if (doing) ended = { how: 'interrupted', at: tick };
		focus = doing = before = undefined;
	}

	let best: { readonly focus: Focus; readonly worth: number } | undefined;
	let fresh = false;
	const own = senses.map(({ by, echo, ...s }) => ({ ...s, family: FAMILY[by[0]!], echo }));
	// One with an alert up has no mind for what the others look at.
	const others = (alerted ? [] : shown).map((s) => ({
		...s,
		family: 'shown' as const,
		echo: undefined
	}));
	for (const { family, where, salience, age, echo } of [...own, ...others]) {
		const c = { family, where, onset: tick - age, salience, last: tick };
		// An older path has answered it, or is about it now: it is no news here, nor is what is left of it.
		if (echo || alerted) {
			known = met(known, c, 'answered', from, tick);
			continue;
		}
		const k = known.find((o) => same(o, c, from));
		const novelty = () =>
			!k || salience >= k.peak + louder ? 1 : Math.max(0, 1 - usedTo(k, tick) / tired);
		// It has come to sense for itself what it had only seen another at: from here on it goes by that.
		if (focus?.family === 'shown' && family !== 'shown' && near(focus.where, where, from)) {
			focus = { ...focus, ...c };
			fresh = true;
			continue;
		}
		if (focus && same(focus, c, from)) {
			// ...and what it has before it itself, no other need show it.
			if (family === 'shown' && focus.family !== 'shown') continue;
			if (c.onset > focus.onset + episode) {
				// Again, and nothing came of the last: it thinks afresh, but for what it is in the middle of.
				known = met(known, focus, 'harmless', from, tick);
				// With no room among those it is more used to, it goes by this once and remembers none of it (#4066).
				const now =
					known.find((o) => same(o, c, from)) ?? met([], focus, 'harmless', from, tick)[0]!;
				const novel = salience >= now.peak + louder ? 1 : 1 - usedTo(now, tick) / tired;
				focus = { ...focus, ...c, novel, ...(doing ? {} : { asked: 0, tried: [] }) };
			} else
				focus = {
					...focus,
					// Of one kind till it is over, whichever way there is more of it.
					...(c.family === focus.family ? { where } : {}),
					onset: Math.max(focus.onset, c.onset),
					salience: fresh ? Math.max(focus.salience, salience) : salience,
					last: tick
				};
			fresh = true;
			continue;
		}
		// What another looks at does not keep fresh what it knows for itself, nor wear it out.
		const hearsay = family === 'shown' && !!k && k.family !== 'shown';
		if (k && c.onset <= k.onset + episode) {
			if (hearsay) continue;
			known = met(known, c, 'answered', from, tick);
			continue;
		}
		const novel = novelty();
		const worth = salience * novel;
		if (worth < least) {
			// It is so used to that by now that it does not look up.
			if (k && !hearsay) known = met(known, c, 'harmless', from, tick);
			continue;
		}
		if (best && worth <= best.worth) continue;
		best = { worth, focus: { ...c, novel, since: tick, asked: 0, tried: [] } };
	}

	if (focus && tick - focus.last > forget) {
		known = met(known, focus, 'harmless', from, tick);
		ended = { how: 'forgotten', at: tick };
		focus = doing = undefined;
	}
	if (best) {
		const now = focus ? focus.salience * focus.novel * (1 - (tick - focus.last) / forget) : 0;
		const takes =
			!focus ||
			(best.focus.salience >= strong && best.worth > now) ||
			(tick - focus.since >= dwell && best.worth > now + margin);
		if (takes) {
			if (focus) {
				known = met(known, focus, 'answered', from, tick);
				before = { where: focus.where, until: focus.last + forget };
				if (doing) ended = { how: 'interrupted', at: tick };
			}
			focus = best.focus;
			doing = undefined;
		}
	}
	return made({ focus, doing, before, ended, known });
}

/** `was` with its focus over and dealt with: one more harmless time, or not harmless at all. */
export function settled(was: Attention, tick: number, harmless = true): Attention {
	const { focus, doing: _, ...rest } = was;
	void _;
	if (!focus) return rest;
	// Its own kind of place is all that is asked about: where it stands makes no odds.
	const how = harmless ? 'harmless' : 'harmful';
	return { ...rest, known: met(was.known, focus, how, NOWHERE, tick) };
}
