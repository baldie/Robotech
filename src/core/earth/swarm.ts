/**
 * The Earth swarm mind in a run (#3507, standard as Directed since #3734): ordinary
 * Scouts that settle what to do next by one table of instincts (./instincts), with or
 * without what they see of each other (./neighbors). ./swarmOption puts Directed
 * (`mind: 'B'`, orders live) in every Earth run by default; `?swarm=current` or the
 * tools' `shipped` arm leaves `RunRules.scouts.swarm` absent so ./scout runs alone.
 *
 * | Mind | Goes by | Sees the others |
 * |---|---|---|
 * | `shipped` | ./scout's own order | no |
 * | `A` | the table | no: it is told there is nobody |
 * | `B` | the same table | yes, by its own eyes |
 *
 * **What it settles.** The three places where ./scout has a real choice, when ./scout
 * comes to it and not before (`ScoutPicks`): whether to leave a quarry in sight for a
 * cell cracked open, which hiding place to look in next, and which place on its rounds
 * is next. The choices and their worth are ./scout's; here they become cues. With nobody
 * in sight the last two come out as shipped, so A is the shipped Scout but for the first.
 *
 * **What it leaves alone.** Senses, claws, ways, flight, harm, a falling house, and
 * whatever a Soldier has told one to do. A quarry nearer than `SCOUT.sure` it is always
 * after. Only ordinary Scouts ever ask here. `muted` keeps the words of whoever leads
 * them, a Soldier or a Royal Command Battloid, from reaching anybody, whatever the mind.
 *
 * **What every arm shares, and is no doing of the instincts.** Which hiding places the
 * others are looking in (`taken`), which plants they are seeing to (`mindedBy`), whose
 * house has a searching eye in it, where they land, and bodies kept apart (`scoutsApart`)
 * all come from ./scout and core/run without anybody seeing anything. A hiding place
 * another is looking in is only taken off the list. A plant another is seeing to is too,
 * and it is also stamped as just been to (./scout `minding`, as shipped): once it is free
 * again its `tending` cue starts from there, though this Scout may never have seen the
 * other. That is the same in A and B, and no sign of either seeing anybody.
 *
 * Data in, data out: no state, no clock, nothing random. Every number is a guess.
 */
import type { Vec3 } from '../math';
import type { RunRules } from '../run';
import type { Rumble } from './houseHarm';
import { shakenBy } from './houseHarm';
import { closeness, feltFrom, type Pulse } from './feel';
import {
	choose,
	explain,
	readInstincts,
	REFERENCE,
	type Choice,
	type Does,
	type Explained,
	type Instincts,
	type Way
} from './instincts';
import { call, cutStrings, dismiss, give, keepOn, rankOf } from './invidOrders';
import {
	NEIGHBORS,
	neighborIds,
	neighborView,
	NO_NEIGHBORS,
	type NeighborProbe,
	type NeighborView
} from './neighbors';
import type { Spot } from './openGround';
import {
	HIDING,
	LEFT_ALONE,
	SCOUT,
	SCOUT_SEARCH,
	scoutUp,
	type Scout,
	type ScoutPicks,
	type ScoutWorld,
	type Worth
} from './scout';
import { callerOf, type SoldierStep } from './soldier';
import type { InvidKind } from './tremors';
import { INVID_SCOUT } from '../guide/skill';

export const MINDS = ['shipped', 'A', 'B'] as const;
export type Mind = (typeof MINDS)[number];

/** One choice a Scout came to, whole (#3512): by these alone it can be put to other weights without the run. */
export interface Asked {
	readonly id: number;
	readonly over: 'quarry or cell' | 'place' | 'round';
	readonly choices: readonly Choice[];
	readonly view: NeighborView;
	/** Its place among `choices`; -1 for none. */
	readonly took: number;
}

/**
 * Tools-only simulation counters (#3508). Filled only when passed on `SwarmPlan.profile`;
 * never affects decisions or run state, and never serialized.
 */
export interface SwarmProfile {
	/** Steps in which an active table prepared Scout pickers (`0` on `shipped`). */
	steps: number;
	/** Total calls to `choose` across all ordinary Scouts. */
	policyCalls: number;
	readonly byKind: {
		stays: number;
		place: number;
		round: number;
	};
	/** Total candidate choices scored by `choose`. */
	choicesEvaluated: number;
	/** Local neighbor queries (`0` on `shipped` and `A`). */
	readonly neighbors: NeighborProbe;
	/** Every choice put to the table, in order, where a tool wants them (#3512). */
	readonly asked?: Asked[];
}

export function createSwarmProfile(): SwarmProfile {
	return {
		steps: 0,
		policyCalls: 0,
		byKind: { stays: 0, place: 0, round: 0 },
		choicesEvaluated: 0,
		neighbors: { views: 0, checks: 0, rays: 0, seen: 0 }
	};
}

/** What a tool asks for: plain data (except an optional tools-only `profile` counter sink). */
export interface SwarmPlan {
	readonly mind: Mind;
	/** The weights of A and B, as a file has them (./instincts `readInstincts`). Absent: the hand-made reference. */
	readonly table?: unknown;
	/** The words of whoever leads them reach nobody; it is still there, and calls. */
	readonly orders?: 'muted';
	/** Every step says what each Scout went by (`RunStep.minds`). */
	readonly tells?: true;
	/** Every step logs leader command events issued and received (`RunStep.orders`). */
	readonly orderLog?: true;
	/** Tools-only query and policy counters (#3508); omitted in normal runs. */
	readonly profile?: SwarmProfile;
}

/** The experiment as a run's rules have it. */
export interface Swarm {
	readonly mind: Mind;
	/** Null for `shipped`. */
	readonly weights: Instincts | null;
	readonly muted: boolean;
	readonly tells: boolean;
	readonly orderLog: boolean;
	readonly profile?: SwarmProfile;
	readonly code: typeof SWARM_CODE;
}

/** One Invid that received a leader command event this step (#3509). */
export interface OrderReceived {
	readonly id: number;
	readonly role: InvidKind;
	/** Resulting `told.phase`, or `'cleared'` when `dismiss` or `cutStrings` (on a seeing Scout) stripped `told`. */
	readonly phase: 'call' | 'go' | 'lost' | 'cleared';
	/** Sent round a side (`told.via`) by `give` or still on one under `keepOn`. */
	readonly via?: true;
	/** Posted to watch a house (`told.post`). */
	readonly post?: true;
	/** Refreshed an order already held from the same leader (`keepOn`). */
	readonly kept?: true;
}

/** One command event issued by a Soldier or Royal Command Battloid this step, and who received it (#3509). */
export interface OrderEvent {
	readonly kind: 'call' | 'give' | 'keepOn' | 'dismiss' | 'cut';
	readonly by: number;
	readonly rank: number;
	/** Caller position for `call`/`dismiss`/`cut`; ordered target for `give`/`keepOn`. */
	readonly at: Vec3;
	/** Cracked cells told to leave alone (`Order.leave`), when non-empty. */
	readonly leave?: readonly Vec3[];
	/** Number of house posts (`Order.posts`), when present. */
	readonly posts?: number;
	/** True when delivery was suppressed by `orders: 'muted'` (so `received` is always empty). */
	readonly muted: boolean;
	readonly received: readonly OrderReceived[];
}

/** How worth in seconds and cost in metres become cues of 0 to 1, always the more for the better. */
export const CUES = {
	/** A place on its rounds: its worth (s) over this, `spare` above the longest walk, comes to a half. */
	round: { half: 240, spare: 200 },
	/** A hiding place this much dearer (m) than the best there could be comes to a half. */
	place: { half: 45 }
} as const;

/** What was weighed at one of its choices, the best three of them, the one it took first. */
export interface Weighed {
	readonly over: 'quarry or cell' | 'place' | 'round';
	/** How many it could have taken. */
	readonly of: number;
	readonly view: NeighborView;
	readonly best: readonly Explained[];
}

/** What one Scout went by in one step, for whoever asks (`SwarmPlan.tells`). */
export interface ScoutTold {
	readonly id: number;
	/** What its own senses had of anything: the quarry made out or only glimpsed, protoculture felt, where a blow came from. */
	readonly stimulus: 'quarry' | 'glimpse' | 'cell' | 'plant' | 'engine' | 'shot' | 'blow' | null;
	/** Those the table was given a view of: none but in `B`. */
	readonly neighbors: readonly number[];
	/** What it is about as the step ends. */
	readonly intent: Does | null;
	/** The choices it came to this step, if any. */
	readonly weighed: readonly Weighed[];
	/** Whose word it is under. */
	readonly order: {
		readonly by: number;
		readonly rank: number;
		readonly phase: 'call' | 'go' | 'lost';
	} | null;
	/** What had its body, whatever it would rather. */
	readonly override: 'down' | 'sky' | 'falling house' | 'order' | 'flight' | 'claw' | null;
	/** Where it really went, m on plan, bodies kept apart and all. */
	readonly moved: Spot;
}

interface Picks extends ScoutPicks {
	readonly weighed: Weighed[];
}
type Hides = ((a: Spot, b: Spot) => boolean) | undefined;

/** The way from `s` to `to`, by the way it faces. */
function wayTo({ position, heading }: Scout, to: Spot): Way {
	const x = to.x - position.x;
	const z = to.z - position.z;
	const d = Math.hypot(x, z);
	if (d < SCOUT.there) return { ahead: 0, right: 0 };
	const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
	return { ahead: (x * sin + z * cos) / d, right: (x * cos - z * sin) / d };
}

/** Who settles things for `me`, one of `all` as the step began. Nothing is looked at until it has a choice. */
function picksFor(
	{ mind, tells, profile }: Swarm,
	weights: Instincts,
	me: Scout,
	all: readonly Scout[],
	world: ScoutWorld,
	hides: Hides
): Picks {
	const weighed: Weighed[] = [];
	let view: NeighborView | undefined;
	const pick = (over: Weighed['over'], choices: readonly Choice[]): Choice | null => {
		view ??=
			mind === 'B'
				? neighborView(me, all, world.sight, hides, NEIGHBORS, profile?.neighbors)
				: NO_NEIGHBORS;
		if (profile) {
			profile.policyCalls++;
			profile.choicesEvaluated += choices.length;
			if (over === 'quarry or cell') profile.byKind.stays++;
			else if (over === 'place') profile.byKind.place++;
			else profile.byKind.round++;
		}
		const took = choose(weights, choices, view);
		profile?.asked?.push({
			...{ id: me.id, over, choices, view },
			took: took ? choices.indexOf(took) : -1
		});
		if (tells && took) {
			const all = explain(weights, choices, view).filter((e) => e.choice.feasible);
			const first = (e: Explained) => Number(e.choice === took);
			all.sort((a, b) => first(b) - first(a) || b.score - a.score);
			weighed.push({ over, of: all.length, view, best: all.slice(0, 3) });
		}
		return took;
	};
	const { hiding, rounds } = world.places;
	return {
		weighed,
		stays(at, cell) {
			const eye = { ...me.position, y: me.position.y + SCOUT.eye };
			const off = Math.hypot(at.x - me.position.x, at.z - me.position.z);
			const contact = 1 - off / INVID_SCOUT.sight.foot;
			const base = { goal: 0, feasible: true };
			const took = pick('quarry or cell', [
				{ ...base, does: 'chase', cues: { contact }, toward: wayTo(me, at) },
				{
					...base,
					does: 'feel',
					cues: { protoculture: closeness(eye, cell) },
					toward: wayTo(me, cell.at)
				}
			]);
			return took?.does === 'chase';
		},
		place(among: readonly Worth[], ms) {
			const lately = 1 - ms / SCOUT_SEARCH.maxMs;
			const { half } = CUES.place;
			return (
				pick(
					'place',
					among.map(({ k, worth }) => ({
						...{ does: 'search', goal: k, feasible: true },
						cues: { evidence: (lately * half) / (half + HIDING.ahead - worth) },
						toward: wayTo(me, hiding[k]!)
					}))
				)?.goal ?? null
			);
		},
		round(among: readonly Worth[]) {
			const { half, spare } = CUES.round;
			return (
				pick(
					'round',
					among.map(({ k, worth }) => {
						const v = Math.max(0, worth + spare);
						return {
							does: rounds[k]!.plant === undefined ? 'walk' : 'tend',
							...{ goal: k, feasible: true, cues: { tending: v / (v + half) } },
							toward: wayTo(me, rounds[k]!)
						};
					})
				)?.goal ?? null
			);
		}
	};
}

/** Who settles things for each of `all`, by its place there; undefined where each does as shipped. */
function picksOf(
	swarm: Swarm,
	all: readonly Scout[],
	world: ScoutWorld,
	hides: Hides
): readonly (Picks | undefined)[] | undefined {
	const { weights, profile } = swarm;
	if (!weights) return undefined;
	if (profile) profile.steps++;
	return all.map((s) => (s.kind ? undefined : picksFor(swarm, weights, s, all, world, hides)));
}

/** What `s` had to go by this step, the first there is. */
function stimulusOf(was: Scout, s: Scout, pulses: readonly Pulse[]): ScoutTold['stimulus'] {
	const { alert } = s;
	if (alert.sees) return alert.state === 'spotted' ? 'quarry' : 'glimpse';
	const { position: p, told } = was;
	const pulse = feltFrom(
		{ ...p, y: p.y + SCOUT.eye },
		pulses.filter(
			(o) =>
				!o.loose || !told?.leave.some((at) => Math.hypot(at.x - o.at.x, at.z - o.at.z) < LEFT_ALONE)
		)
	);
	if (pulse) return pulse.loose ? 'cell' : pulse.rooted ? 'plant' : pulse.runs ? 'engine' : 'shot';
	return alert.shot ? 'blow' : null;
}

function intentOf(s: Scout, stimulus: ScoutTold['stimulus'], w: ScoutWorld): Does | null {
	if (!scoutUp(s) || s.flight?.sky) return null;
	if (s.alert.state === 'spotted') return 'chase';
	if (s.alert.state === 'heard')
		return ['cell', 'plant', 'engine', 'shot'].includes(stimulus ?? '') ? 'feel' : 'search';
	return w.places.rounds[s.mind.next]?.plant === undefined ? 'walk' : 'tend';
}

function overrideOf(
	was: Scout,
	s: Scout,
	rumbles: readonly Rumble[] | undefined
): ScoutTold['override'] {
	if (!scoutUp(s)) return 'down';
	if (was.flight?.sky) return 'sky';
	if (was.flight) return 'flight';
	const has = s.alert.state === 'spotted' && s.alert.sees;
	if (rumbles?.length && shakenBy(rumbles, was.position, has)) return 'falling house';
	const { told } = was;
	if (told && (told.look || told.post || (told.via && s.alert.state !== 'unaware'))) return 'order';
	return s.claw && s.claw.phase !== 'rest' ? 'claw' : null;
}

/** What each ordinary Scout of `all` went by in the step that left them as `now`; undefined unless it was asked for. */
function toldOf(
	swarm: Swarm,
	all: readonly Scout[],
	now: readonly Scout[],
	world: ScoutWorld,
	by: {
		readonly pulses: readonly Pulse[];
		readonly rumbles: readonly Rumble[] | undefined;
		readonly picks: readonly (Picks | undefined)[] | undefined;
		readonly hides: Hides;
	}
): readonly ScoutTold[] | undefined {
	if (!swarm.tells) return undefined;
	return all.flatMap((was, k): ScoutTold[] => {
		if (was.kind) return [];
		const s = now[k]!;
		const { told } = was;
		const stimulus = scoutUp(s) ? stimulusOf(was, s, by.pulses) : null;
		return [
			{
				id: s.id,
				stimulus,
				neighbors: swarm.mind === 'B' ? neighborIds(was, all, world.sight, by.hides) : [],
				intent: intentOf(s, stimulus, world),
				weighed: by.picks?.[k]?.weighed ?? [],
				order: told ? { by: told.by, rank: told.rank, phase: told.phase } : null,
				override: overrideOf(was, s, by.rumbles),
				moved: { x: s.position.x - was.position.x, z: s.position.z - was.position.z }
			}
		];
	});
}

/**
 * Deliver or suppress leader command events for the swarm experiment (#3509), logging
 * both issued and received events when asked (`orderLog` or `tells`). When muted, delivery
 * is suppressed before `invidOrders` runs so no Scout's memory (`told`, `alert`, `mind`)
 * is ever touched or deleted post hoc. When unmuted, applies the exact same sequence as
 * `soldierStep.relay` (`cutStrings`, `dismiss`, `call`, `keepOn`/`give`), preserving
 * higher-rank precedence (#3432).
 */
function relayOf(
	swarm: Swarm,
	now: readonly Scout[],
	went: readonly SoldierStep[],
	relay?: (scouts: readonly Scout[], steps: readonly SoldierStep[]) => readonly Scout[]
): { readonly scouts: readonly Scout[]; readonly orders?: readonly OrderEvent[] } {
	if (!relay) return { scouts: now };
	const log = swarm.orderLog || swarm.tells;
	if (!log) return { scouts: swarm.muted ? now : relay(now, went) };

	const events: OrderEvent[] = [];
	let cur = now;
	const apply = (
		kind: OrderEvent['kind'],
		by: number,
		rank: number,
		at: Vec3,
		next: () => readonly Scout[],
		more: Pick<OrderEvent, 'leave' | 'posts'> = {}
	) => {
		if (swarm.muted) {
			events.push({ kind, by, rank, at, ...more, muted: true, received: [] });
			return;
		}
		const after = next();
		const received: OrderReceived[] = [];
		for (let i = 0; i < cur.length; i++) {
			const prev = cur[i]!;
			const s = after[i]!;
			if (s === prev) continue;
			const { told } = s;
			const kept =
				kind === 'keepOn' &&
				prev.told?.by === by &&
				prev.told.phase === 'go' &&
				told?.phase === 'go';
			received.push({
				id: s.id,
				role: s.kind ?? 'scout',
				phase: told ? told.phase : 'cleared',
				...(told?.via ? { via: true as const } : {}),
				...(told?.post ? { post: true as const } : {}),
				...(kept ? { kept: true as const } : {})
			});
		}
		cur = after;
		events.push({ kind, by, rank, at, ...more, muted: false, received });
	};

	for (const { scout, down, calls, order, over } of went) {
		if (scout.kind !== 'soldier' && scout.kind !== 'royalCommand') continue;
		const rank = rankOf(scout);
		if (down) apply('cut', scout.id, rank, scout.position, () => cutStrings(cur, scout.id));
		if (over) apply('dismiss', scout.id, rank, scout.position, () => dismiss(cur, scout.id));
		if (calls) apply('call', scout.id, rank, scout.position, () => call(cur, callerOf(scout)));
		if (order) {
			const kind = scout.royal ? 'keepOn' : 'give';
			apply(
				kind,
				scout.id,
				order.rank,
				order.at,
				() => (scout.royal ? keepOn : give)(cur, callerOf(scout), order),
				{
					...(order.leave.length ? { leave: order.leave } : {}),
					...(order.posts?.length ? { posts: order.posts.length } : {})
				}
			);
		}
	}
	return events.length ? { scouts: cur, orders: events } : { scouts: cur };
}

export const SWARM_CODE = { picksOf, relayOf, toldOf } as const;

/**
 * `rules` with `plan` in them. A plan that is not wholly right is no plan: the very
 * same `rules` come back, the Scouts as shipped, and `why` says what was wrong. So
 * they do for a plan that asks for nothing.
 */
export function withSwarm(
	rules: RunRules,
	plan: SwarmPlan
): { readonly rules: RunRules; readonly why: string | null } {
	const { mind, table = REFERENCE, orders, tells, orderLog, profile } = plan;
	const refused = (why: string) => ({ rules, why });
	if (!rules.scouts) return refused('there are no Scouts here');
	if (!MINDS.includes(mind)) return refused(`no mind called ${String(mind)}`);
	if (orders !== undefined && orders !== 'muted')
		return refused(`orders are muted or not: ${String(orders)}`);
	let weights: Instincts | null = null;
	if (mind !== 'shipped') {
		const read = readInstincts(table);
		if (!read.ok) return refused(read.why);
		({ weights } = read.table);
	} else if (plan.table !== undefined) return refused('the shipped mind has no table');
	const muted = orders === 'muted';
	if (!weights && !muted && !tells && !orderLog && !profile) {
		if (!rules.scouts.swarm) return { rules, why: null };
		const scouts = { ...rules.scouts } as {
			-readonly [K in keyof NonNullable<RunRules['scouts']>]: NonNullable<RunRules['scouts']>[K];
		};
		delete scouts.swarm;
		return { rules: { ...rules, scouts }, why: null };
	}
	const swarm: Swarm = {
		mind,
		weights,
		muted,
		tells: !!tells,
		orderLog: !!orderLog,
		...(profile ? { profile } : {}),
		code: SWARM_CODE
	};
	return { rules: { ...rules, scouts: { ...rules.scouts, swarm } }, why: null };
}
