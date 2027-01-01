/**
 * Where ./trial.scripts can be played in a town, and what each case then stages (#4063). By
 * the ground and the game's own senses alone: nobody has moved yet, so a site is fit or not
 * for every arm alike, and one that is not says why. One site serves every size of a kind,
 * the smaller its first so many, and every variant, which all begin as one and the same run.
 */
import type { Rect } from '../../../../src/core/city/layout';
import type { Cue as Payload } from '../../../../src/core/earth/colony/evidence';
import { project } from '../../../../src/core/earth/colony/project';
import { acuityOf, mediumOf } from '../../../../src/core/earth/colony/senses';
import { DECOY } from '../../../../src/core/earth/decoy';
import { FLOWERS } from '../../../../src/core/earth/flowers';
import { ORDERS } from '../../../../src/core/earth/invidOrders';
import { neighborIds } from '../../../../src/core/earth/neighbors';
import { openGroundOf, type Spot } from '../../../../src/core/earth/openGround';
import { scoutAt, type Scout } from '../../../../src/core/earth/scout';
import { HEARS } from '../../../../src/core/earth/soldierStep';
import { TOWN } from '../../../../src/core/earth/town';
import { STEP_MS } from '../../../../src/core/loop';
import type { RunRules } from '../../../../src/core/run';
import type { Beat, Pose, SwarmCase } from '../cases';
import type { Injected } from '../colony.inject';
import { rulesFor } from '../runner';
import {
	apart,
	cm,
	crowd,
	from,
	gapsOf,
	toward,
	townOf,
	type Gap,
	type Town
} from '../scenarios.ground';
import { NUMBERS, type Case, type KindName, type Split } from './scorecard.plan';
import type { Cue, Staging } from './scorecard.staging';
import { SCRIPTS, STUFF, type Stuff } from './trial.scripts';
import { blockedWorld } from './trial.town';

/** The ms after `t` ticks, to the microsecond: what every event is told by. */
export const msAt = (t: number) => Math.round(t * STEP_MS * 1000) / 1000;
export const ticksAt = (ms: number) => Math.round(ms / STEP_MS);
/** The step from which each arm has its own mind. */
export const HANDOVER = ticksAt(NUMBERS.handoverMs);
/** The first thing happens on this tick of the ledger: as good as at once after it, on whole ms. */
export const FIRST = HANDOVER + 3;
/** The most there are in a case a verdict rests on. */
const MOST = 16;

// ---- A town ----

export interface Open {
	readonly seed: number;
	readonly rules: RunRules;
	readonly town: Town;
	/** Every spot of the town on the grid a Protoculture sense rounds to (`GRID` of colony/project): what is felt there is felt right there. */
	readonly spots: readonly Spot[];
	/** The openings two could just about go through, by who asks. */
	readonly gaps: (least: number, most: number) => readonly Gap[];
}
/** The words every case's town is laid with. One set for all sizes, a Soldier's too. */
export const TOWN_CASE = { words: '&saddlegun=off', rng: 1, death: false, soldiers: 1 } as const;
export function openTown(seed: number): Open {
	const rules = rulesFor({ town: seed, ...TOWN_CASE });
	const town = townOf(rules.scouts!.world, rules.drive?.cars);
	const spots: Spot[] = [];
	for (let x = -TOWN.mainReach + 16; x <= TOWN.mainReach - 16; x += 8)
		for (let z = -TOWN.sideReach + 16; z <= TOWN.sideReach - 16; z += 8)
			// Not the very middle, where the player that is not there is put (./trial.play).
			if (x || z) spots.push({ x: Math.round(x / 8) * 8 + 0, z: Math.round(z / 8) * 8 + 0 });
	const known = new Map<string, Gap[]>();
	const gaps = (least: number, most: number) => {
		const key = `${least} ${most}`;
		const got = known.get(key) ?? gapsOf(town, least, most);
		known.set(key, got);
		return got;
	};
	return { seed, rules, town, spots, gaps };
}

// ---- What a case is ----

/** What is done to a run just before one of its steps, from 0. */
export type Doing = { readonly step: number } & (
	| { readonly does: 'back'; readonly ids: readonly number[] }
	| { readonly does: 'mine'; readonly at: Spot }
	| { readonly does: 'kill'; readonly id: number }
	| {
			readonly does: 'cell' | 'flower';
			/** Seconds in, for ./disturb, and the starting places it goes by. */
			readonly at: number;
			readonly by: 'all' | 'last';
	  }
);
/** Where one starts, and what it is on its way to on its rounds, by its place among them; absent, as its own memory has it. */
export interface Stand extends Pose {
	readonly bound?: number;
}
export interface Fixture {
	readonly staging: Staging;
	readonly starts: readonly Stand[];
	/** They are stood where they start before every step short of this. */
	readonly held: number;
	readonly script: readonly Injected[];
	readonly doings: readonly Doing[];
	/** From the handover on, the first never sees the second (`Staging.cut`, the other way about). */
	readonly hidden?: { readonly from: number; readonly of: number };
	/** Stands on the ground of them all from the handover on. */
	readonly blocks: readonly Rect[];
	/** Absent: nobody is there but the Invid. */
	readonly player?: SwarmCase['player'];
	readonly hands: readonly Beat[];
	/** The player begins out of all their senses: nobody has got away from anybody till one of them is roused. */
	readonly hides?: true;
	/** Its one cue is the player's own engine (./trial.controls). */
	readonly engine?: true;
}
/** What a cue's evidence goes by in the ledger, so that it can be told whose it is. */
export const keyOf = (cue: number) => `cue:${cue}`;

/** A kind laid out in a town: its starts for the most there can be, and what each variant does. */
export interface Site {
	/** Scouts, in the order they are taken; and the Soldier's place, if it can have one. */
	readonly scouts: readonly Stand[];
	readonly soldier: Pose | null;
	readonly fixture: (c: Case, starts: readonly Stand[]) => Fixture;
	/** What was measured of the ground, m unless it says otherwise. */
	readonly proof: Readonly<Record<string, number>>;
}

function shuffled<T>(list: readonly T[], rnd: () => number): T[] {
	const out = [...list];
	for (let k = out.length - 1; k > 0; k--) {
		const j = Math.floor(rnd() * (k + 1));
		[out[k], out[j]] = [out[j]!, out[k]!];
	}
	return out;
}

const pose = (role: Pose['role'], p: Spot, heading: number): Pose => ({
	role,
	...{ x: cm(p.x), z: cm(p.z), heading: cm(heading) }
});
/** `s` on its way to its `bound`, which it left longer ago than any other. */
export function boundFor(s: Scout, { bound }: Stand): Scout {
	if (bound === undefined) return s;
	const long = Math.min(...s.mind.been) - 600_000;
	const been = s.mind.been.map((t, k) => (k === bound ? long : t));
	return { ...s, mind: { ...s.mind, been, next: bound } };
}
const facing = (p: Spot, q: Spot) => pose('scout', p, toward(p, q));
const bodyOf = (o: Open, p: Pose, id = 1): Scout =>
	scoutAt(o.rules.scouts!.world, p, p.heading, id);

export const payloadOf = (stuff: Stuff, p: Spot): Payload => ({
	at: { x: p.x, y: stuff.up, z: p.z },
	...{ radius: stuff.radius, channels: stuff.channels, life: stuff.life, echo: [] }
});
/** Whether a Scout stood as `p` would sense it, as it happens or while it lies there. */
export function senses(o: Open, p: Pose, what: Payload): boolean {
	const s = bodyOf(o, p);
	return (
		project(what, s.position, s.heading, acuityOf(s)!, mediumOf(s, o.rules)) !== null ||
		(what.life > 0 &&
			project(what, s.position, s.heading, acuityOf(s)!, mediumOf(s, o.rules), 1) !== null)
	);
}
/** Whether it would whichever way it turned. */
const could = (o: Open, p: Pose, what: Payload) =>
	[0, 1, 2, 3].some((k) => senses(o, { ...p, heading: (k * Math.PI) / 2 }, what));

/** How far a Scout goes on its rounds while a blast's smoke hangs (m). */
const WALKS = 9;
/** `p`, and as far from it as that each way. */
const walkFrom = (o: Open, p: Pose): readonly Pose[] => [
	p,
	...EIGHT.map((yaw): Pose => ({ ...p, ...from(p, yaw, WALKS) })).filter((w) => o.town.stands(w))
];

/** Places on their rounds for `n` more, who sense none of `what` where they stand, `off` m or more from `named`. */
export function others(
	o: Open,
	n: number,
	named: readonly Pose[],
	what: readonly Payload[],
	off: number,
	rnd: () => number,
	/** None of them could sense it from near there either. */
	strict = false
): Pose[] | null {
	const out: Pose[] = [];
	const rounds = o.rules.scouts!.world.places.rounds.filter((p) => p.plant === undefined);
	for (const p of shuffled(rounds, rnd)) {
		if (out.length === n) break;
		const q = pose('scout', p, Math.atan2(p.look.x - p.x, p.look.z - p.z));
		if (!o.town.stands(q) || named.some((s) => apart(s, q) < off)) continue;
		if (out.some((s) => apart(s, q) < 12) || what.some((w) => senses(o, q, w))) continue;
		if (strict && what.some((w) => walkFrom(o, q).some((near) => could(o, near, w)))) continue;
		out.push(q);
	}
	return out.length === n ? out : null;
}
/** Somewhere a Soldier can stand near `p`, looking at `at`. */
function soldierBy(o: Open, p: Spot, at: Spot, taken: readonly Spot[]): Pose | null {
	const range = { near: 8, far: 36, most: 1 };
	const [s] = crowd(o.town, p, range, (q) => taken.every((t) => apart(t, q) > 5));
	return s ? pose('soldier', s, toward(s, at)) : null;
}

/** The ways of `who` to `at`: how long, for the nearest and the furthest, and whether there is one for all. */
export function waysTo(o: Open, who: readonly Spot[], at: Spot) {
	const ways = who.map((p) => ({ ...o.town.way(p, at), straight: apart(p, at) }));
	const long = ways.map((w) => Math.max(w.long, w.straight));
	return {
		nearM: cm(Math.min(...ways.map((w) => w.straight))),
		farM: cm(Math.max(...long)),
		reachable: ways.every((w) => w.there)
	};
}

type Asked = Pick<Cue, 'id' | 'as' | 'harm' | 'witnesses' | 'nearM' | 'farM' | 'reachable'>;
export const cueOf = (
	tick: number,
	{ life, beats }: Pick<Stuff, 'life' | 'beats'>,
	more: Asked
): Cue => {
	const { id, as, harm, witnesses, nearM, farM, reachable } = more;
	return {
		...{ id, at: msAt(tick), lastsMs: msAt(beats?.for ?? life), harm, as },
		...{ witnesses, nearM, farM, reachable }
	};
};
export const happens = (tick: number, id: number, stuff: Stuff, p: Spot): Injected[] => {
	const { at, radius, channels, life } = payloadOf(stuff, p);
	const { every, for: long } = stuff.beats ?? { every: 1, for: 0 };
	return Array.from({ length: Math.floor(long / every) + 1 }, (_, k) => ({
		...{ tick: tick + k * every, key: keyOf(id), at, radius, channels, life }
	}));
};

export const rosterOf = (starts: readonly Pose[]): Staging['roster'] =>
	starts.map(({ role }, k) => ({ id: k + 1, role: role === 'soldier' ? 'soldier' : 'scout' }));
export const plain = { doings: [], blocks: [], hands: [] } as const;
/** How many of `named` there are among `c`'s Scouts, by their ids. */
const upTo = (c: Case, named: number) =>
	Array.from({ length: Math.min(named, c.total - c.leaders) }, (_, k) => k + 1);

// ---- The kinds with nobody in them ----

export type Layer = (o: Open, split: Split, rnd: () => number, kind: KindName) => Site | null;
/** The first of `list`, in the stream's own order, that `lay` finds a site at; it gives up after `most`. */
export function firstOf<T>(
	list: readonly T[],
	rnd: () => number,
	lay: (p: T) => Site | null,
	most = 4000
): Site | null {
	for (const p of shuffled(list, rnd).slice(0, most)) {
		const site = lay(p);
		if (site) return site;
	}
	return null;
}
export const EIGHT = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => (k * Math.PI) / 4);

/** Two side by side, `far` m from `p` by `yaw`, both of whom sense `what` there. */
export function pairAt(o: Open, p: Spot, yaw: number, far: number, aside: number, what: Payload) {
	const mid = from(p, yaw, far);
	const two = [0, 5].map((side): Pose => {
		const q = from(mid, yaw, 0, side);
		return pose('scout', q, toward(q, p) + aside);
	});
	return two.every((q) => o.town.stands(q) && senses(o, q, what)) ? two : null;
}

const notice: Layer = (o, split, rnd) => {
	const { what, far, aside } = SCRIPTS.notice[split];
	const stuff = STUFF[what];
	return firstOf(o.spots, rnd, (p) => {
		const seen = payloadOf(stuff, p);
		if (!o.town.stands(p)) return null;
		for (const yaw of EIGHT) {
			const two = pairAt(o, p, yaw, far, aside, seen);
			if (!two) continue;
			const ways = waysTo(o, two, p);
			const soldier = soldierBy(o, two[0]!, p, two);
			const more = ways.reachable && soldier && others(o, MOST - 2, two, [seen], 25, rnd);
			if (!more) continue;
			const all = [...two, ...more];
			// The same thing where nobody can tell of it, whichever way they turn, and not next door either.
			const away = shuffled(o.spots, rnd)
				.slice(0, 600)
				.find(
					(q) =>
						apart(q, p) > 60 &&
						o.town.stands(q) &&
						!all.some((s) => apart(s, q) < 30 || could(o, s, payloadOf(stuff, q)))
				);
			if (!away) continue;
			const off = waysTo(o, two, away);
			return {
				...{ scouts: all, soldier, proof: { far: ways.nearM, hidden: off.nearM } },
				fixture(c, starts) {
					const hidden = c.variant === 'hidden';
					const as = hidden ? 'hidden' : c.variant === 'quiet' ? 'sham' : 'real';
					const witnesses = upTo(c, 2);
					// Out there it is nothing to get to: they are to be done with nothing, by when they would be with the real one.
					const way = hidden ? { ...ways, reachable: off.reachable } : ways;
					const cue = cueOf(FIRST, stuff, { id: 1, as, harm: 'harmless', witnesses, ...way });
					return {
						staging: { case: c.id, roster: rosterOf(starts), cues: [cue] },
						...{ starts, held: FIRST - 1, ...plain },
						script: as === 'sham' ? [] : happens(FIRST, 1, stuff, hidden ? away : p)
					};
				}
			};
		}
		return null;
	});
};

/** How far round from `yaw` `to` is from `p` (radians). */
const off = (p: Spot, yaw: number, to: Spot) => {
	const turn = toward(p, to) - yaw;
	return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
};
/** ...within what its eyes take in, with room to spare. */
const AHEAD = 0.9;

/**
 * Three in a chain. The second and third are on their way somewhere ahead already, the same
 * place in every arm (`Stand.bound`): the second gets there, and has to settle where next, while the
 * first is about its cue in front of it. Left to the memory each is put there with, nearly
 * all of them turned their backs at once, and nothing could have passed between them.
 */
const NEAR_RISE = [6, 8, 10, 12, 14, 16, 18, 20, 22, 24];
const relay: Layer = (o, split, rnd) => {
	const { leg, turn, wall, rise } = SCRIPTS.relay[split];
	const { sight } = o.rules.scouts!.world;
	const hides = o.rules.storm?.stormHides;
	const [wisp, plume] = [STUFF.wisp, STUFF.plume];
	const { rounds } = o.rules.scouts!.world.places;
	const open = rounds.flatMap((p, k) => (p.plant === undefined ? [{ p, k }] : []));
	const places = open.flatMap(({ p, k }) =>
		EIGHT.flatMap((yaw) =>
			(rise ? NEAR_RISE : [8, 11, 14, 17]).map((short) => ({
				b: from(p, yaw, -short),
				yaw,
				next: k
			}))
		)
	);
	const turns = [0, 0.5, 1].flatMap((k) => {
		const by = turn[0] + k * (turn[1] - turn[0]);
		return [by, -by];
	});
	return firstOf(
		places,
		rnd,
		({ b, yaw, next }) => {
			const a = from(b, yaw, leg);
			const { look, ...stop } = rounds[next]!;
			const { height } = o.town.ground;
			if (rise && height(b.x, b.z) < height(a.x, a.z) + rise) return null;
			if (off(stop, toward(stop, look), a) > AHEAD) return null;
			if (!o.town.stands(b) || !o.town.stands(a)) return null;
			for (const by of turns) {
				const c = from(b, yaw + by, leg);
				if (!o.town.stands(c)) continue;
				if (rise && height(b.x, b.z) < height(c.x, c.z) + rise) continue;
				for (const out of [0, 0.5, -0.5, 1, -1]) {
					const raw = from(a, yaw + out, 12);
					const p = { x: Math.round(raw.x / 4) * 4 + 0, z: Math.round(raw.z / 4) * 4 + 0 };
					const seen = payloadOf(wisp, p);
					const then = open.find(
						({ p: q }) => apart(q, c) > 8 && off(c, toward(c, b), q) < AHEAD / 2
					);
					if (!then) continue;
					const chain: Stand[] = [
						facing(a, p),
						{ ...facing(b, a), bound: next },
						{ ...facing(c, b), bound: then.k }
					];
					if (!senses(o, chain[0]!, seen) || chain.slice(1).some((s) => could(o, s, seen)))
						continue;
					const bodies = chain.map((s, k) => bodyOf(o, s, k + 1));
					const sees = (k: number) => neighborIds(bodies[k]!, bodies, sight, hides).join();
					// Each sees the one before it and no other: the third has nothing of the first, turned to it or not.
					const third = { ...bodies[2]!, heading: toward(c, a) };
					if (sees(1) !== '1' || sees(2) !== '2') continue;
					if (neighborIds(third, bodies, sight, hides).includes(1)) continue;
					if (wall && apart(a, c) > 60) continue;
					// The common cue: in the same place if they can all see that far, or the nearest where they can.
					const common = [
						p,
						...[...o.spots].sort((q, r) => apart(q, b) - apart(r, b)).slice(0, 120)
					]
						.filter((q) => chain.every((s) => apart(s, q) > 6 && senses(o, s, payloadOf(plume, q))))
						.at(0);
					if (!common) continue;
					const [one, all] = [waysTo(o, chain, p), waysTo(o, chain, common)];
					if (!one.reachable || !all.reachable) continue;
					const far = others(o, MOST - 3, chain, [seen, payloadOf(plume, common)], 45, rnd);
					if (!far) continue;
					const soldier = soldierBy(o, a, p, chain);
					return {
						...{ scouts: [...chain, ...far], soldier },
						proof: { legs: leg, across: cm(apart(a, c)), cue: cm(apart(b, p)) },
						fixture(k, starts) {
							const shared = k.variant === 'common';
							const stuff = shared ? plume : wisp;
							const cue = cueOf(FIRST, stuff, {
								...{ id: 1, as: 'real', harm: 'harmless' },
								...{ witnesses: shared ? [1, 2, 3] : [1], ...(shared ? all : one) }
							});
							const cut = k.variant === 'broken';
							return {
								staging: {
									...{ case: k.id, roster: rosterOf(starts), cues: [cue], chain: [1, 2, 3] },
									...(cut ? { cut: [2, 3] as const } : {})
								},
								...{ starts, held: FIRST - 1, ...plain },
								script: happens(FIRST, 1, stuff, shared ? common : p),
								...(cut ? { hidden: { from: 3, of: 2 } } : {})
							};
						}
					};
				}
			}
			return null;
		},
		Infinity
	);
};

const falseAlarm: Layer = (o, split, rnd) => {
	const { what, far, aside, danger, beyond } = SCRIPTS.falseAlarm[split];
	const [stuff, harm] = [STUFF[what], STUFF[danger]];
	const { count, everyMs } = NUMBERS.repeats;
	const LAST = ticksAt(95_000);
	return firstOf(o.spots, rnd, (p) => {
		if (!o.town.stands(p)) return null;
		for (const yaw of EIGHT) {
			const two = pairAt(o, p, yaw, far, aside, payloadOf(stuff, p));
			const q = from(p, yaw, -beyond);
			const bad = payloadOf(harm, q);
			if (!two || !o.town.stands(q) || !two.every((s) => senses(o, s, bad))) continue;
			const [ways, off] = [waysTo(o, two, p), waysTo(o, two, q)];
			const soldier = soldierBy(o, two[0]!, p, two);
			if (!ways.reachable || !off.reachable || !soldier) continue;
			const more = others(o, MOST - 2, two, [payloadOf(stuff, p), bad], 25, rnd);
			if (!more) continue;
			return {
				...{ scouts: [...two, ...more], soldier, proof: { far: ways.nearM, danger: off.nearM } },
				fixture(c, starts) {
					const as = c.variant === 'quiet' ? 'sham' : 'real';
					const witnesses = upTo(c, 2);
					const at = (k: number) => (k < count ? FIRST + k * ticksAt(everyMs) : LAST);
					const cues = Array.from({ length: count + 1 }, (_, k) =>
						k < count
							? cueOf(at(k), stuff, { id: k + 1, as, harm: 'harmless', witnesses, ...ways })
							: cueOf(at(k), harm, { id: k + 1, as, harm: 'danger', witnesses, ...off })
					);
					return {
						staging: { case: c.id, roster: rosterOf(starts), cues },
						...{ starts, held: FIRST - 1, ...plain },
						// Whoever saw the first is stood there again for each of the rest, with all it has got used to.
						doings: cues.slice(1).map((_, k) => ({
							...{ step: at(k + 1) - 1, does: 'back', ids: witnesses }
						})),
						script:
							as === 'sham'
								? []
								: cues.flatMap((_, k) =>
										happens(at(k), k + 1, k < count ? stuff : harm, k < count ? p : q)
									)
					};
				}
			};
		}
		return null;
	});
};

const leaderless: Layer = (o, split, rnd) => {
	const { bangs, lostMs, split: flank } = SCRIPTS.leaderless[split];
	const bang = STUFF.blast;
	return firstOf(o.spots, rnd, (s) => {
		if (!o.town.stands(s)) return null;
		const near = crowd(o.town, s, { near: 8, far: 30, most: 12 }, () => true);
		// Apart from each other, and where they see it fall.
		const four: Pose[] = [];
		for (const p of near) {
			if (four.length === 4 || four.some((q) => apart(p, q) < 6)) continue;
			const q = facing(p, s);
			if (senses(o, q, payloadOf({ ...STUFF.wisp, up: 1.2, life: 0 }, s))) four.push(q);
		}
		if (four.length < 4) return null;
		const [least, most] = flank ? [ORDERS.flank + 34, 75] : [30, 60];
		const about = four.flatMap((q) => walkFrom(o, q));
		const at: Spot[] = [];
		for (const p of shuffled(o.spots, rnd)) {
			if (at.length === bangs.length) break;
			const d = apart(p, s);
			if (d < least || d > Math.min(most, HEARS.blast) || !o.town.stands(p)) continue;
			// Heard by the Soldier alone: no Scout has any sight of it, however it turns, nor while its smoke hangs from as far as it could walk by then.
			const bad = payloadOf(bang, p);
			if (at.some((q) => apart(p, q) < 25) || about.some((q) => could(o, q, bad))) continue;
			if (o.town.way(s, p).there) at.push(p);
		}
		if (at.length < bangs.length) return null;
		const blasts = at.map((p) => payloadOf(bang, p));
		const more = others(o, MOST - 5, four, blasts, 25, rnd, true);
		if (!more) return null;
		const soldier = pose('soldier', s, toward(s, at[0]!));
		return {
			...{ scouts: [...four, ...more], soldier },
			proof: { sent: cm(apart(s, at[0]!)) },
			fixture(c, starts) {
				const followers = upTo(c, 4);
				const lost = FIRST + ticksAt(lostMs);
				const sham = c.variant === 'living';
				const { life } = STUFF.loss;
				const ways = waysTo(o, starts.slice(0, followers.length), s);
				return {
					staging: {
						...{ case: c.id, roster: rosterOf(starts) },
						// The fall itself is there to be seen. In `living` nothing falls, and nobody has it to see.
						cues: [
							cueOf(
								lost,
								{ life },
								{
									...{ id: 1, as: 'real', harm: 'harmless', witnesses: followers, ...ways }
								}
							)
						],
						loss: {
							...{ leader: c.total, orderAt: msAt(FIRST), at: msAt(lost), followers, sham }
						}
					},
					...{ starts, held: FIRST - 1, ...plain, script: [] },
					doings: [
						...at.map((p, k) => ({
							...{ step: FIRST - 1 + ticksAt(bangs[k]!), does: 'mine' as const, at: p }
						})),
						...(sham ? [] : [{ step: lost - 1, does: 'kill' as const, id: c.total }])
					]
				};
			}
		};
	});
};

/** A cell falls a metre and cracks before it calls (./disturb). */
const FALLS_MS = 1000;
/** Nobody further off than this (m) is meant to come for a cell: it has long gone quiet by the time they could. */
const CALLED = 150;
const watch: Layer = (o, split, rnd) => {
	const scouts = others(o, MOST, [], [], 0, rnd);
	if (!scouts) return null;
	return {
		...{ scouts, soldier: null, proof: {} },
		fixture(c, starts) {
			const { things } = SCRIPTS.watch[split];
			const as = c.variant === 'quiet' ? 'sham' : 'real';
			const cues = things.map(({ kind, at }, k) => {
				const cell = kind === 'cell';
				const lastsMs = cell ? DECOY.callMs + FALLS_MS : FLOWERS.callMs;
				return {
					...{ id: k + 1, at: at * 1000, lastsMs, harm: 'harmless' as const, as },
					// Who will be near by then, nobody can say. A cell calls ten seconds; a torn plant is felt all over town.
					...{ witnesses: [], nearM: 0, farM: cell ? CALLED : 300, reachable: true }
				} satisfies Cue;
			});
			return {
				staging: { case: c.id, roster: rosterOf(starts), cues },
				...{ starts, held: 0, ...plain, script: [] },
				doings:
					as === 'sham'
						? []
						: things.map(({ kind, at, by }) => ({ step: ticksAt(at * 1000), does: kind, at, by }))
			};
		}
	};
};

/** Four walls round `p`, a Scout's body short of the near side of what it could reach from outside. */
const RING = { inner: 5.5, thick: 1.4 } as const;
export const ringOf = ({ x, z }: Spot): readonly Rect[] => {
	const [a, b] = [RING.inner, RING.inner + RING.thick];
	return [
		{ x0: x - b, x1: x + b, z0: z - b, z1: z - a },
		{ x0: x - b, x1: x + b, z0: z + a, z1: z + b },
		{ x0: x - b, x1: x - a, z0: z - a, z1: z + a },
		{ x0: x + a, x1: x + b, z0: z - a, z1: z + a }
	];
};
/** Whether the straight way from `a` to `b` goes through `r`. */
function crosses(a: Spot, b: Spot, r: Rect): boolean {
	let [t0, t1] = [0, 1];
	for (const [p, d, lo, hi] of [
		[a.x, b.x - a.x, r.x0, r.x1],
		[a.z, b.z - a.z, r.z0, r.z1]
	] as const) {
		if (Math.abs(d) < 1e-9) {
			if (p < lo || p > hi) return false;
			continue;
		}
		const [u, v] = [(lo - p) / d, (hi - p) / d];
		t0 = Math.max(t0, Math.min(u, v));
		t1 = Math.min(t1, Math.max(u, v));
	}
	return t0 < t1;
}

const reach: Layer = (o, split, rnd) => {
	const { round, houses = 0, gate, blocked, far: off = 42 } = SCRIPTS.reach[split];
	const { town, rules } = o;
	const { layout, world } = rules.scouts!.world;
	const throb = STUFF.throb;
	const gaps = gate ? o.gaps(gate.wide[0], gate.wide[1]).filter((g) => g.deep >= 2) : [];
	return firstOf(o.spots, rnd, (p) => {
		if (!town.stands(p)) return null;
		const ring = ringOf(p);
		// Room for the walls that shut it in, and nobody's house in them.
		if (layout.buildings.some(({ lot }) => ring.some((r) => overlaps(r, lot)))) return null;
		const nearby = gaps.filter((g) => apart(g, p) < 30);
		if (gate && !nearby.length) return null;
		const range = { near: Math.min(18, off - 16), far: off, most: off > 42 ? 60 : 24 };
		for (const w of crowd(town, p, range, (q) => !town.spies(q, p))) {
			const between = layout.buildings.filter(({ lot }) => crosses(w, p, lot)).length;
			if (between < houses) continue;
			const beside = crowd(town, w, { near: 4, far: 8, most: 1 }, (q) => !town.spies(q, p))[0];
			if (!beside) continue;
			const two = [facing(w, p), facing(beside, p)];
			const fits = (blocks: readonly Rect[]) => {
				const ground = openGroundOf(layout, blockedWorld(world, blocks));
				return two.map((s) => {
					const way = town.way(s, p, ground);
					return { ...way, k: way.long / apart(s, p) };
				});
			};
			const good = (list: ReturnType<typeof fits>) =>
				list.every((v) => v.there && v.k >= round[0] && v.k <= round[1]);
			const open = fits([]);
			let blocks: readonly Rect[] = [];
			if (gate) {
				if (!open.every((v) => v.there)) continue;
				const passed = nearby.find((g) =>
					fits([g.rect]).every((v, k) => !v.there || v.long > gate.more * open[k]!.long)
				);
				if (!passed) continue;
				if (blocked) blocks = [passed.rect];
			}
			const ways = blocks.length ? fits(blocks) : open;
			if (!good(ways) || fits([...blocks, ...ring]).some((v) => v.there)) continue;
			const more = others(o, MOST - 2, two, [payloadOf(throb, p)], 25, rnd);
			const soldier = soldierBy(o, w, p, two);
			if (!more || !soldier) continue;
			const [near, far] = [two.map((s) => apart(s, p)), ways.map((v) => v.long)];
			return {
				...{ scouts: [...two, ...more], soldier },
				proof: { near: cm(Math.min(...near)), way: cm(Math.max(...far)), houses: between },
				fixture(c, starts) {
					const open = c.variant === 'open';
					const n = upTo(c, 2).length;
					const cue = cueOf(FIRST, throb, {
						...{ id: 1, as: 'real', harm: 'harmless', witnesses: upTo(c, 2) },
						nearM: cm(Math.min(...far.slice(0, n))),
						farM: cm(Math.max(...far.slice(0, n))),
						reachable: open
					});
					return {
						staging: { case: c.id, roster: rosterOf(starts), cues: [cue] },
						...{ starts, held: FIRST - 1, ...plain },
						script: happens(FIRST, 1, throb, p),
						blocks: open ? blocks : [...blocks, ...ring]
					};
				}
			};
		}
		return null;
	});
};
const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;

export const LAYERS: Partial<Record<KindName, Layer>> = {
	...{ notice, relay, falseAlarm, leaderless, watch, reach }
};

/** `site`'s starts for `c`: its first Scouts, and the Soldier last. */
export function startsFor(c: Case, site: Site): readonly Stand[] {
	const scouts = site.scouts.slice(0, c.total - c.leaders);
	if (scouts.length < c.total - c.leaders) throw new Error(`${c.id}: room for ${scouts.length}`);
	if (!c.leaders) return scouts;
	if (!site.soldier) throw new Error(`${c.id}: nowhere for a Soldier`);
	return [...scouts, site.soldier];
}
