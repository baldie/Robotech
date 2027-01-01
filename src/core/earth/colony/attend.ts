/**
 * Attention in a run (#4059): each Invid's own (./attention), a tick on from what it sensed at
 * the end of the last, and what a Scout does about it (./curiosity) while nothing older has a
 * claim on it. `withCuriosity` puts it on a run that keeps evidence (../colonyOption); without it
 * the Invid sense and do nothing about it (./index).
 */
import type { Run, RunRules } from '../../run';
import { clamp } from '../../math';
import { shakenBy, type Rumble } from '../houseHarm';
import { NEIGHBORS, neighborView, NO_NEIGHBORS } from '../neighbors';
import { openGroundOf, type Spot } from '../openGround';
import { scoutUp, type Heed, type Scout } from '../scout';
import { SOLDIER } from '../soldier';
import { STEP_MS } from '../../loop';
import { TROOPER } from '../trooper';
import {
	bearingTo,
	notice,
	settled,
	type Act,
	type Attention,
	type Ended,
	type Focus
} from './attention';
import { showingIn, shownTo, type Shown } from './company';
import { cuesOf } from './cues';
import {
	CURIOUS,
	CURIOUS_REFERENCE,
	goOn,
	optionsFor,
	pickAct,
	readCurious,
	worthOf,
	type Curious,
	type Option
} from './curiosity';

/** What has a claim on one before any curiosity of its own, the first there is. */
export type Hold =
	'down' | 'sky' | 'knocked' | 'alert' | 'order' | 'falling house' | 'claw' | 'flight' | 'busy';

/** What one had its mind on in one step and did about it, where a tool asks (`CuriousPlan.tells`). */
export interface CuriousTold {
	readonly id: number;
	readonly kind: NonNullable<Scout['kind']> | 'scout';
	readonly focus: Focus | null;
	readonly hold: Hold | null;
	/** What it could have done, where it came to a choice this step. */
	readonly options?: readonly (Option & { readonly worth: number })[];
	/** What it settled on this step. */
	readonly chose?: Act;
	/** By its own senses alone, or because of others it saw: it would have done something else without them. */
	readonly by?: 'direct' | 'social';
	/** What it is about, and whether its body did that. */
	readonly doing: Act | null;
	readonly executed: boolean;
	readonly ended?: Ended;
	/** Where it really went, m on plan, and how far round it turned. */
	readonly moved: { readonly x: number; readonly z: number };
	readonly turned: number;
}

export interface CuriousPlan {
	/** A `CuriousTable` as a file has it. Absent: the hand-set reference. */
	readonly table?: unknown;
	readonly tells?: true;
}
export interface Curiosity {
	readonly weights: Curious;
	readonly tells: boolean;
	readonly code: typeof CURIOUS_CODE;
}

/** Everybody's attention for one step. */
export interface Attending {
	/** The Invid with theirs a tick on, in the order they came. */
	readonly scouts: readonly Scout[];
	/** What each Scout is to do about it, for ../scout `stepScout`. */
	readonly heeds: readonly (Heed | undefined)[];
	/** Number `k` as its own step left it, turned to what it looks at: for those that are no Scout. */
	turned(k: number, now: Scout): Scout;
	/** What each went by, given how the step left them. */
	told(now: readonly Scout[]): readonly CuriousTold[] | undefined;
}

/** What has a claim on `s` before its curiosity. `alert` and `order` are the game's own paths, which nothing here writes to. */
function holdOf(s: Scout, rumbles: readonly Rumble[] | undefined): Hold | null {
	if (!scoutUp(s)) return 'down';
	if (s.flight?.sky) return 'sky';
	if (s.knocked) return 'knocked';
	// ...one it is still making out as well: that has its eyes already.
	if (s.alert.state !== 'unaware' || s.alert.sees) return 'alert';
	if (s.told) return 'order';
	if (!s.flight && rumbles?.length && shakenBy(rumbles, s.position, false)) return 'falling house';
	if (s.claw) return 'claw';
	if (s.flight) return 'flight';
	const { soldier, trooper } = s;
	if (soldier && (soldier.point || soldier.laser || soldier.search)) return 'busy';
	return trooper && trooper.phase !== 'up' ? 'busy' : null;
}

/** Those that are no Scout look up from what is this much news to them (0..1), and at no more than that: nothing to tune. */
const LOOKS = 0.25;
/** ...and those of them whose whole body turns to it, how fast (radians a second). An Enforcer and a Royal have only their bearing (./expression). */
const TURNS: Partial<Record<NonNullable<Scout['kind']>, number>> = {
	soldier: SOLDIER.turn,
	shockTrooper: TROOPER.turn
};
const looks = ({ salience, novel, tried }: Focus): readonly Option[] => [
	{ does: 'carry on', feasible: true, cues: {} },
	{ does: 'glance', feasible: !tried.length && salience * novel >= LOOKS, cues: {} }
];

/** What one came to a choice of. */
type Settled = Pick<CuriousTold, 'options' | 'chose' | 'by'>;
interface Minded {
	readonly scout: Scout;
	readonly hold: Hold | null;
	readonly settled?: Settled;
}

/** `s` with `a` on its mind. */
function minding(s: Scout, a: Attention | undefined): Scout {
	if (a) return a === s.attention ? s : { ...s, attention: a };
	return calm(s);
}
/** `s` with nothing on its mind, and used to nothing. */
export function calm(s: Scout): Scout {
	if (!s.attention) return s;
	const out: { -readonly [K in keyof Scout]: Scout[K] } = { ...s };
	delete out.attention;
	return out;
}

/** What `a` has it doing, gone: something else came first. Its mind may be on the thing still. */
function dropped(a: Attention, tick: number): Attention {
	const { doing: _, ...rest } = a;
	void _;
	return { ...rest, ended: { how: 'interrupted', at: tick } };
}

/** Where it looks to have `where` before it: the place, or that way from where it is now. */
function lookAt({ position }: Scout, where: Focus['where']): Spot {
	if (where.kind === 'patch') return where;
	const a = bearingTo(position, where);
	return { x: position.x + Math.sin(a) * 20, z: position.z + Math.cos(a) * 20 };
}

function attending(
	run: Run,
	rules: RunRules,
	rumbles: readonly Rumble[] | undefined,
	fallen: ((building: number) => boolean) | undefined
): Attending | undefined {
	const kit = rules.scouts;
	const curious = kit?.colony?.curious;
	const { scouts: all, colony, others, opening } = run;
	if (!kit || !curious || !colony || !all || others || opening) return undefined;
	const { tick } = colony;
	const { weights, tells } = curious;
	const { world, swarm } = kit;
	const hides = rules.storm?.stormHides;
	/** Whether `s` goes by what it sees of the others: a Scout, and not where a tool has taken them out of its view. */
	const social = (s: Scout) => !s.kind && swarm?.mind === 'B';
	const showing = showingIn(all, tick);
	/** What others have plainly noticed, as `s` sees them. */
	const company = (s: Scout): readonly Shown[] =>
		social(s) ? shownTo(s, all, showing, world.sight, hides) : [];

	/** What `s` settles on about `a`'s focus, all of them as the step began. */
	const settle = (s: Scout, a: Attention, focus: Focus): readonly [Attention, Settled] => {
		// One look at them for this choice and no other (../swarm has its own), and none where those have none.
		const view = social(s)
			? neighborView(s, all, world.sight, hides, NEIGHBORS, swarm?.profile?.neighbors)
			: NO_NEIGHBORS;
		const ground = openGroundOf(world.layout, world.world, fallen);
		const options = s.kind ? looks(focus) : optionsFor(s, focus, ground, tick, view);
		const pick = (from: readonly Option[]): Option =>
			(s.kind ? from.find((o) => o.does === 'glance' && o.feasible) : pickAct(weights, from)) ??
			from[0]!;
		const took = pick(options);
		const told = (): Settled => {
			const alone = options.map(
				({ cues: { company: _, ...cues }, ...o }) => (void _, { ...o, cues })
			);
			return {
				options: options.map((o) => ({ ...o, worth: worthOf(weights, o) })),
				chose: took.does,
				// What it only saw another at it would not have on its mind at all.
				by: focus.family !== 'shown' && pick(alone).does === took.does ? 'direct' : 'social'
			};
		};
		const next: Attention =
			took.does === 'carry on'
				? settled(a, tick)
				: {
						...a,
						focus: { ...focus, asked: focus.asked + 1 },
						doing: { does: took.does, since: tick, ...(took.to ? { to: took.to } : {}) }
					};
		return [next, tells ? told() : {}];
	};

	const minded = all.map((s): Minded => {
		const hold = holdOf(s, rumbles);
		if (hold === 'down') return { scout: calm(s), hold };
		const senses = s.senses ?? [];
		const shown = company(s);
		if (!senses.length && !shown.length && !s.attention) return { scout: s, hold };
		const alerted = s.alert.state !== 'unaware';
		let a = notice(s.attention, { tick, from: s.position, senses, shown, alerted });
		let settledOn: Settled | undefined;
		// It flies to where it is going, too: that is no stop.
		if (a?.doing) a = hold && hold !== 'flight' ? dropped(a, tick) : goOn(a, s, tick);
		if (a?.focus && !a.doing && !hold) {
			if (a.focus.asked >= CURIOUS.asks) a = settled(a, tick);
			else [a, settledOn] = settle(s, a, a.focus);
		}
		let scout = minding(s, a);
		const [was, now] = [s.attention?.doing, a?.doing];
		// Off somewhere else, or back to what it was at: it works out its way there now.
		if (!s.kind && (was?.does !== now?.does || was?.to !== now?.to))
			scout = { ...scout, mind: { ...s.mind, thinkMs: 0, dwellMs: 0 } };
		return { scout, hold, ...(settledOn ? { settled: settledOn } : {}) };
	});

	/** What number `k` is about, if its body is free to be. */
	const about = (k: number) => {
		const { scout, hold } = minded[k]!;
		const { doing, focus } = scout.attention ?? {};
		return doing && focus && (!hold || hold === 'flight') ? { doing, focus, scout } : null;
	};
	const heeds = minded.map(({ scout }, k): Heed | undefined => {
		const a = scout.kind ? null : about(k);
		if (!a) return undefined;
		return { look: lookAt(scout, a.focus.where), ...(a.doing.to ? { to: a.doing.to } : {}) };
	});
	const turning = new Set<number>();
	return {
		scouts: minded.map((m) => m.scout),
		heeds,
		turned(k, now) {
			const a = now.kind && about(k);
			const rate = now.kind && TURNS[now.kind];
			if (!a || !rate || holdOf(now, undefined)) return now;
			// Only one that its own step left standing: it is on its way nowhere, and at nothing.
			const { position: p, heading } = a.scout;
			if (now.position.x !== p.x || now.position.z !== p.z || now.speed > 0) return now;
			turning.add(k);
			const off = bearingTo(p, a.focus.where) - heading;
			const most = (rate * STEP_MS) / 1000;
			const by = clamp(Math.atan2(Math.sin(off), Math.cos(off)), -most, most);
			return { ...now, heading: Math.atan2(Math.sin(heading + by), Math.cos(heading + by)) };
		},
		told(now) {
			if (!tells) return undefined;
			return minded.map(({ scout, hold, settled: on }, k): CuriousTold => {
				const { focus, doing, ended } = scout.attention ?? {};
				const was = all[k]!;
				const s = now[k]!;
				const round = s.heading - was.heading;
				const free = !!about(k) && s.alert.state === 'unaware' && !s.alert.sees && scoutUp(s);
				return {
					...{ id: scout.id, kind: scout.kind ?? 'scout', focus: focus ?? null, hold },
					...on,
					doing: doing?.does ?? null,
					executed: free && (scout.kind ? turning.has(k) : true),
					...(ended?.at === tick ? { ended: ended.how } : {}),
					moved: { x: s.position.x - was.position.x, z: s.position.z - was.position.z },
					turned: Math.atan2(Math.sin(round), Math.cos(round))
				};
			});
		}
	};
}

export const CURIOUS_CODE = { attending, cuesOf } as const;

/** `rules`, which must keep evidence (./index `withColony`), with `plan`; the same `rules`, and why, where it is not right. */
export function withCuriosity(
	rules: RunRules,
	{ table = CURIOUS_REFERENCE, tells }: CuriousPlan = {}
): { readonly rules: RunRules; readonly why: string | null } {
	const { scouts } = rules;
	if (!scouts?.colony) return { rules, why: 'no evidence is kept for them to go by (withColony)' };
	const read = readCurious(table);
	if (!read.ok) return { rules, why: read.why };
	const curious: Curiosity = { weights: read.table.weights, tells: !!tells, code: CURIOUS_CODE };
	const colony = { ...scouts.colony, curious };
	return { rules: { ...rules, scouts: { ...scouts, colony } }, why: null };
}
