/**
 * Whom an Intruder goes for in a world of several players (#3031; multiplayer
 * spec section 7.5). The minds (guide/roam, guide/tactics, ./bossMoves) take one
 * quarry as an argument, as ever: this only chooses whose they are handed.
 *
 * It gives them knowledge and scripts nothing (Decision 0021). A foe has the
 * same eyes and ears for everybody (guide/alert), and what it knows of each
 * player is that player's own `Alert`: the one it is after in `roam.alert`,
 * where its mind reads it, and of up to `TARGETS.known - 1` others in `minds`.
 *
 * - **Seen beats heard, near beats far**, a pilot close by beats a machine, and
 *   the one it is after has a bonus, so it does not dither.
 * - **A hit from somebody else** turns it at once: any hit, unless it has spotted
 *   the one it is after; then only a real one (`harm`).
 * - **The wave spreads**: a foe leaves a player half the wave is on already, while
 *   it sees another. One that was shot into turning does not (`turnMs`).
 *
 * Each foe's part is on its own record (`Lead.hunt`), on the run's clock, with no
 * chance in it. A player alone is not chosen: core/run asks this only where a
 * world has named its players, so single player's foes have no `hunt` at all.
 *
 * Every number in TARGETS is a guess (taste:pacing), not yet seen by David.
 * Engine-free.
 */
import { createAlert, shotFrom, type Alert } from '../guide/alert';
import { leadAlive, type Lead } from '../guide/lead';
import type { Quarry, Roam } from '../guide/roam';
import { createTactic } from '../guide/tactics';
import { length, sub, type Vec3 } from '../math';
import type { PlayerId } from '../players/id';
import type { BossMoves } from './bossMoves';

export const TARGETS = {
	/** Players one foe keeps in mind at once, the one it is after among them. */
	known: 4,
	/** The one it is after counts as this much nearer, metres. */
	keep: 80,
	/** A pilot on foot this near, metres, counts as `pilot` metres nearer. */
	close: 60,
	pilot: 200,
	/** The one it is after is as good as seen this long after it last saw them, ms. */
	blindMs: 1500,
	/** Harm by somebody else, as a share of its hits-to-kill, that turns it off one it has spotted: three rounds for a pod, a second of fire for the boss. */
	harm: 0.05,
	/** Hits further apart than this, ms, do not add up. */
	harmMs: 2000,
	/** Turned by a hit, it stays on whoever fired this long, ms. */
	turnMs: 6000
} as const;
export type TargetTuning = { readonly [K in keyof typeof TARGETS]: number };

/** A player a foe can go for, and how the minds read them. */
export interface Prey {
	readonly id: PlayerId;
	readonly quarry: Quarry;
}

/** One foe's choice, on its record (`Lead.hunt`). */
export interface Hunt {
	/** Whom it is after; null while there is nobody to be after. */
	readonly after: PlayerId | null;
	/** Ms since it last saw them, no further than `TARGETS.blindMs`. */
	readonly blindMs: number;
	/** What it knows of the others. */
	readonly minds: Readonly<Record<PlayerId, Alert>>;
	/** What somebody it is not after has done to it lately, and the run's clock at the last of it. */
	readonly harm?: { readonly by: PlayerId; readonly amount: number; readonly at: number };
	/** The run's clock when a hit last turned it. */
	readonly turnedAt?: number;
}

/** A player as one foe weighs them. */
export interface Weighed {
	readonly id: PlayerId;
	readonly metres: number;
	readonly afoot: boolean;
	readonly alert?: Alert | undefined;
}

/** How well it has a player: 2 seen, 1 heard or lost sight of, 0 not known of. */
function hasOf({ id, alert }: Weighed, hunt: Pick<Hunt, 'after' | 'blindMs'>, t: TargetTuning) {
	if (!alert || alert.state === 'unaware') return 0;
	const mine = id === hunt.after && alert.state === 'spotted' && hunt.blindMs < t.blindMs;
	return alert.sees || mine ? 2 : 1;
}

/** `known`, the one it would rather go for first. */
export function ranked(
	known: readonly Weighed[],
	hunt: Pick<Hunt, 'after' | 'blindMs'>,
	t: TargetTuning = TARGETS
): readonly Weighed[] {
	const far = (k: Weighed) =>
		k.metres - (k.afoot && k.metres < t.close ? t.pilot : 0) - (k.id === hunt.after ? t.keep : 0);
	return known
		.map((k) => ({ k, has: hasOf(k, hunt, t), far: far(k) }))
		.sort((a, b) => b.has - a.has || a.far - b.far || (a.k.id < b.k.id ? -1 : 1))
		.map(({ k }) => k);
}

/** What one step of the choice reads. */
export interface Choosing {
	/** Everybody they can go for now. */
	readonly prey: readonly Prey[];
	/** `foe`'s next look and listen for one player, from what it knew of them (guide/roam `awareOf`). */
	readonly sense: (foe: Lead, slot: number, quarry: Quarry, was: Alert) => Alert;
	/** The foes that hold still, their minds at rest: in a grip, or in the song's hold. */
	readonly rests?: (foe: Lead) => boolean;
	readonly clock: number;
	readonly dtMs: number;
}

/** A foe with a mind to make up: up, and loose in the city. */
const loose = (foe: Lead | null): foe is Lead & { readonly roam: Roam } =>
	leadAlive(foe) && !!foe.roam && !foe.drop;

/** The boss's swarm is on its way to whoever she locked on to (./bossMoves): they had the warning. */
const lockedOn = (foe: Lead): boolean => foe.boss?.bay === 'lock' || foe.boss?.bay === 'away';

const gapTo = (foe: Lead, quarry: Quarry): number => length(sub(quarry.position, foe.position));

/** How much a player asks to be kept in mind: near, or as good as half as far when it hears them. */
function noticed(foe: Lead, quarry: Quarry): number {
	const metres = gapTo(foe, quarry);
	const hears = quarry.noise?.some((n) => !n.world && length(sub(n.at, foe.position)) <= n.reach);
	return hears ? metres / 2 : metres;
}

/** `foes` (as `allFoes` lists them), each after whom it goes for this step. */
export function chosen(
	foes: readonly (Lead | null)[],
	c: Choosing,
	t: TargetTuning = TARGETS
): readonly (Lead | null)[] {
	/** How many are after each player, kept as each makes up its mind. */
	const on = new Map<PlayerId, number>();
	const count = (id: PlayerId | null | undefined, n: number) => {
		if (id != null) on.set(id, (on.get(id) ?? 0) + n);
	};
	let wave = 0;
	for (const foe of foes) {
		if (!loose(foe)) continue;
		wave++;
		count(foe.hunt?.after, 1);
	}
	const most = Math.ceil(wave / 2);
	return foes.map((foe, slot) => {
		if (!loose(foe)) return foe;
		count(foe.hunt?.after, -1);
		const out = choice(foe, slot, c, (id) => (on.get(id) ?? 0) >= most, t);
		count(out.hunt!.after, 1);
		return out;
	});
}

/** One foe's look at the others, and its choice; `full` says who has their share of the wave without it. */
function choice(
	foe: Lead & { readonly roam: Roam },
	slot: number,
	c: Choosing,
	full: (id: PlayerId) => boolean,
	t: TargetTuning
): Lead {
	const was = foe.hunt;
	const now = c.prey.find((p) => p.id === was?.after);
	const after = now?.id ?? null;
	const resting = !!c.rests?.(foe);
	// Those it keeps in mind beside the one it is after: whoever shot it, then the nearest and the loudest.
	const shooter = was?.harm?.by;
	const others = c.prey
		.filter((p) => p !== now)
		.map((p) => ({ p, far: p.id === shooter ? -1 : noticed(foe, p.quarry) }))
		.sort((a, b) => a.far - b.far || (a.p.id < b.p.id ? -1 : 1))
		.slice(0, now ? t.known - 1 : t.known)
		.map(({ p }) => p);
	const minds: Record<PlayerId, Alert> = {};
	for (const { id, quarry } of others) {
		const knew = was?.minds[id] ?? createAlert();
		minds[id] = resting ? knew : c.sense(foe, slot, quarry, knew);
	}
	const alert = now ? foe.roam.alert : undefined;
	const blindMs = alert?.sees ? 0 : Math.min(t.blindMs, (was?.blindMs ?? 0) + c.dtMs);
	const harm = was?.harm && c.clock - was.harm.at <= t.harmMs ? was.harm : undefined;
	const turnedAt =
		was?.turnedAt !== undefined && c.clock - was.turnedAt < t.turnMs ? was.turnedAt : undefined;
	const stay: Hunt = {
		after,
		blindMs,
		minds,
		...(harm ? { harm } : {}),
		...(turnedAt === undefined ? {} : { turnedAt })
	};
	// Its mind is made up: at rest, or a swarm on its way.
	if (now && (resting || lockedOn(foe))) return { ...foe, hunt: stay };
	// A hit turns it at once, unless one has just now.
	const struck =
		now && harm && turnedAt === undefined && minds[harm.by]
			? alert?.state !== 'spotted' || harm.amount >= t.harm * (foe.toKill ?? foe.health.max)
			: false;
	if (struck) return turned(foe, stay, harm!.by, c.clock);
	if (now && (turnedAt !== undefined || (alert && alert.lookMs > c.dtMs)))
		return { ...foe, hunt: stay };
	const weighed = [...(now ? [now] : []), ...others].map(({ id, quarry }): Weighed => ({
		id,
		metres: gapTo(foe, quarry),
		afoot: quarry.afoot,
		alert: id === after ? alert : minds[id]
	}));
	const order = ranked(weighed, stay, t);
	const best = order[0];
	if (!best) return was?.after === null ? { ...foe, hunt: stay } : turned(foe, stay, null);
	// Half the wave is on them: another it sees, or was after and lost sight of this moment.
	const spare = full(best.id)
		? order.find((k) => !full(k.id) && hasOf(k, stay, t) === 2)
		: undefined;
	const to = (spare ?? best).id;
	if (to === after) return { ...foe, hunt: stay };
	// The first it is ever after is no turn: its mind goes on as it was.
	if (!was) {
		delete minds[to];
		return { ...foe, hunt: { ...stay, after: to } };
	}
	return turned(foe, stay, to);
}

/**
 * The boss's bay as she turns to somebody else, whoever she had locked on to
 * being gone: a lock is taken again, with all of its warning, and of a swarm
 * under way the missiles that have not left stay in the bay.
 */
function unlocked(boss: BossMoves): BossMoves {
	if (boss.bay === 'lock') return { ...boss, bay: 'loaded', bayMs: 0 };
	return boss.bay === 'away' ? { ...boss, queue: 0 } : boss;
}

/**
 * `foe` after `to` from now on (null: nobody), with what it knew of them. What
 * it was doing about the last one is over: the burst, the search, the way
 * round, the hunch. Its telegraph starts again, so nobody is shot at unwarned.
 */
function turned(
	foe: Lead & { readonly roam: Roam },
	hunt: Hunt,
	to: PlayerId | null,
	turnedAt?: number
): Lead {
	const { after } = hunt;
	const minds: Record<PlayerId, Alert> = { ...hunt.minds };
	const alert = (to !== null && minds[to]) || createAlert();
	if (to !== null) delete minds[to];
	if (after !== null && foe.roam.alert) minds[after] = foe.roam.alert;
	const roam: { -readonly [K in keyof Roam]: Roam[K] } = {
		...foe.roam,
		alert,
		left: 0,
		bursts: 0,
		aimFrom: null,
		aimTo: null,
		target: -1,
		actionMs: 0
	};
	delete roam.aimAt;
	delete roam.cannonDue;
	delete roam.search;
	delete roam.buildingSearch;
	delete roam.parked;
	delete roam.flank;
	delete roam.trial;
	if (roam.tactic) {
		const { sinceCall, smashed, last } = roam.tactic;
		roam.tactic = { ...createTactic(), sinceCall, smashed, last };
	}
	return {
		...foe,
		roam,
		...(foe.boss ? { boss: unlocked(foe.boss) } : {}),
		hunt: {
			after: to,
			minds,
			// Out of its sight till it has seen them.
			blindMs: alert.sees ? 0 : TARGETS.blindMs,
			...(turnedAt === undefined ? {} : { turnedAt })
		}
	};
}

/** `foe` hurt by `by`, whose shot came from `from` (absent: no shot): remembered, if they are not whom it is after. */
export function harmedBy(
	foe: Lead,
	by: PlayerId,
	amount: number,
	clock: number,
	from?: Vec3,
	t: TargetTuning = TARGETS
): Lead {
	const { hunt } = foe;
	if (!hunt || by === hunt.after) return foe;
	const was = hunt.harm;
	const more = was?.by === by && clock - was.at <= t.harmMs ? was.amount : 0;
	const harm = { by, amount: more + amount, at: clock };
	const minds = from
		? { ...hunt.minds, [by]: shotFrom(hunt.minds[by] ?? createAlert(), from) }
		: hunt.minds;
	return { ...foe, hunt: { ...hunt, minds, harm } };
}
