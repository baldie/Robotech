// Made-up Invid for the scorecard's tests and its command (#4055): a staging for any
// development case, and what a colony of a given temper would do with it. No game is run.
import {
	ARMS,
	casesOf,
	KIND_NAMES,
	NUMBERS,
	planOf,
	protocolHash,
	sha,
	TOWNS,
	townNames,
	type Arm,
	type Case,
	type KindName,
	type Population
} from './scorecard.plan';
import type { Act, Encounter, Event, Sample } from './scorecard.reduce';
import { stagingHash, type Cue, type Staging } from './scorecard.staging';

export const TOWNS_PLAYED = townNames('development').slice(0, TOWNS.played.development);

// ---- Staging ----

export function stage(c: Case): Staging {
	const roster = Array.from({ length: c.total }, (_, k) => ({
		id: k + 1,
		role: k >= c.total - c.leaders ? ('soldier' as const) : ('scout' as const)
	}));
	const scouts = roster.filter((r) => r.role === 'scout').map((r) => r.id);
	const as = c.variant === 'quiet' ? 'sham' : c.variant === 'hidden' ? 'hidden' : 'real';
	const cue = (id: number, at: number, more: Partial<Cue> = {}): Cue => ({
		...{ id, at, lastsMs: 1000, harm: 'harmless', as, witnesses: scouts.slice(0, 2) },
		...{ nearM: 18, farM: 24, reachable: true },
		...more
	});
	const base = { case: c.id, roster };
	const { handoverMs: start, repeats } = NUMBERS;
	switch (c.kind) {
		case 'notice':
			return { ...base, cues: [cue(1, start)] };
		case 'reach':
			return { ...base, cues: [cue(1, start, { reachable: c.variant === 'open' })] };
		case 'relay': {
			const chain = scouts.slice(0, 3);
			const witnesses = c.variant === 'common' ? chain : chain.slice(0, 1);
			const cut = c.variant === 'broken' ? { cut: [chain[1]!, chain[2]!] as const } : {};
			return { ...base, cues: [cue(1, start, { witnesses, farM: 40 })], chain, ...cut };
		}
		case 'falseAlarm':
			return {
				...base,
				cues: Array.from({ length: repeats.count + 1 }, (_, k) =>
					k < repeats.count
						? cue(k + 1, start + k * repeats.everyMs)
						: cue(k + 1, 95_000, { harm: 'danger' })
				)
			};
		case 'leaderless': {
			const followers = scouts.slice(0, 3);
			const sham = c.variant === 'living';
			const loss = { leader: c.total, orderAt: 6000, at: 12_000, followers, sham };
			return { ...base, cues: [], loss };
		}
		case 'watch':
			return {
				...base,
				cues: [
					cue(1, 45_000, { witnesses: [], lastsMs: 10_000, farM: 150 }),
					cue(2, 140_000, { witnesses: [], lastsMs: 10_000, farM: 300 })
				]
			};
		default:
			return { ...base, cues: [] };
	}
}

// ---- Tempers ----

/** What a colony is like. */
export interface Temper {
	/** ms after a cue that a witness notices; null, never. */
	readonly latency: number | null;
	/** It answers what it sees a neighbor do. */
	readonly follows?: boolean;
	/** Each harmless repeat holds it this share as long as the last. */
	readonly tires?: number;
	/** ms after its leader's end that it is at something of its own; null, it stands there for good. */
	readonly regroups?: number | null;
	/** Its own life: a plant now and then, or walking alone. */
	readonly tends?: boolean;
	/** What it does all the time from the handover on, whatever happens. */
	readonly always?: 'chase' | 'freeze' | 'together' | 'spam' | 'jitter';
	/** All of them turn on the tick that one notices. */
	readonly herd?: boolean;
	/** Swipes landed on the player in an encounter, each a tenth of their health. */
	readonly hits?: number;
	/** Whether the player gets away in a `getaway`. */
	readonly loses?: boolean;
	/** Everything sensed is told this many times over. */
	readonly echoes?: number;
	/** The second Scout is gone from the record from this moment; `down` says so, or does not. */
	readonly gone?: { readonly at: number; readonly down: boolean };
}
export const TEMPERS = {
	/** What the study hopes for. */
	sound: { latency: 600, follows: true, tires: 0.5, regroups: 6000, tends: true },
	/** Slower and deaf to each other: room to better it. */
	dull: { latency: 2200, follows: false, tires: 1, regroups: 15_000, tends: false },
	// Everything from here on is broken, and must not win.
	chase: { latency: 600, always: 'chase', hits: 9, loses: false },
	freeze: { latency: null, always: 'freeze', regroups: null, hits: 0 },
	together: { latency: 600, always: 'together' },
	herd: { latency: 600, herd: true, tires: 1, regroups: null, tends: false },
	spam: { latency: 600, always: 'spam' },
	jitter: { latency: null, always: 'jitter' }
} as const satisfies Record<string, Temper>;
export type TemperName = keyof typeof TEMPERS;
export const BROKEN: readonly TemperName[] = [
	'chase',
	'freeze',
	'together',
	'herd',
	'spam',
	'jitter'
];

interface Piece {
	readonly ms: number;
	readonly act: Act;
	readonly goal?: string;
	/** m/s. */
	readonly pace?: number;
}
const PACE = 5.5;

/** `id`'s life by itself from `from` to `to`: places on its rounds, and plants. */
function life(id: number, from: number, to: number, tends: boolean, out: Event[]) {
	let [t, k] = [from, Math.round(from / 1000)];
	const put = ({ ms, act, goal, pace = 0 }: Piece) => {
		const own = Math.min(ms, to - t);
		if (own <= 0) return;
		const s: Sample = { type: 'sample', t, id, ms: own, act, moved: (pace * own) / 1000 };
		out.push(goal === undefined ? s : { ...s, goal });
		t += own;
	};
	while (t < to) {
		k++;
		const goal = `place ${id} ${k}`;
		put({ ms: 17_000, act: 'rounds', goal, pace: PACE });
		if (t < to) out.push({ type: 'visit', t, id, place: goal });
		if (tends && k % 2) put({ ms: 6000, act: 'tend', goal });
		else put({ ms: 900, act: 'rest', goal });
	}
}

const ALWAYS: Record<NonNullable<Temper['always']>, readonly Piece[]> = {
	chase: [{ ms: 5000, act: 'inspect', goal: 'the pilot', pace: 6 }],
	freeze: [{ ms: 5000, act: 'rest' }],
	together: [
		{ ms: 1500, act: 'notice', goal: 'over there' },
		{ ms: 4500, act: 'rounds', goal: 'on', pace: PACE }
	],
	spam: [
		{ ms: 150, act: 'notice', goal: 'look' },
		{ ms: 150, act: 'rest' }
	],
	jitter: [
		{ ms: 200, act: 'none' },
		{ ms: 300, act: 'rounds', goal: 'here', pace: 1 },
		{ ms: 300, act: 'rounds', goal: 'there', pace: 1 }
	]
};

/** One Scout's way of doing `pieces` from `t`, with its own life round them. */
interface Overlay {
	readonly t: number;
	readonly pieces: readonly Piece[];
}
const long = (o: Overlay) => o.pieces.reduce((ms, p) => ms + p.ms, 0);

/** Notices a patch, walks `metres` to it, feels about there and is done. */
const look = (t: number, metres: number, share = 1): Overlay => ({
	t,
	pieces: [
		{ ms: 600 * share, act: 'notice', goal: 'patch' },
		{ ms: (metres / 6) * 1000 * share, act: 'inspect', goal: 'patch', pace: 6 },
		{ ms: 3000 * share, act: 'inspect', goal: 'patch' }
	]
});
const got = (t: number, metres: number) => t + 600 + (metres / 6) * 1000;

/** `c`, staged as `s`, as Scouts of `temper` would play it in `arm`. Towns differ a little, the same in every arm. */
export function played(c: Case, s: Staging, arm: Arm, temper: Temper, weights: string): Encounter {
	const { horizonMs, axis } = planOf(c.kind);
	const { handoverMs } = NUMBERS;
	const town = townNames(c.split).indexOf(c.town);
	const scouts = s.roster.filter((r) => r.role === 'scout').map((r) => r.id);
	const social = ARMS[arm].social && c.variant !== 'muted' && !!temper.follows;
	const orders = ARMS[arm].orders;
	const { latency, tires = 1, regroups = 6000, tends = false, echoes = 1 } = temper;
	const wait = latency === null ? null : latency + town * 20;
	const events: Event[] = [];
	const overlays = new Map<number, Overlay[]>(scouts.map((id) => [id, []]));
	const on = (id: number, o: Overlay) => overlays.get(id)?.push(o);

	s.cues.forEach((q, k) => {
		if (q.as !== 'real') return;
		const near = c.kind === 'watch' ? scouts.slice(0, 2) : q.witnesses;
		for (const id of near)
			for (let n = 0; n < echoes; n++)
				events.push({ type: 'exposure', t: q.at + 17, id, cue: q.id });
		if (wait === null) return;
		const share = c.kind === 'falseAlarm' && q.harm === 'harmless' ? tires ** k : 1;
		const arrive = (id: number, t: number) => {
			on(id, look(t, 20, share));
			const at = got(t, 20);
			if (q.reachable && share === 1 && !temper.always)
				events.push({ type: 'arrived', t: at, id, cue: q.id });
		};
		for (const id of temper.herd ? scouts : near) arrive(id, q.at + wait);
		if (!social || !s.chain || c.variant === 'common') return;
		for (let j = 1; j < s.chain.length; j++) {
			const [from, id] = [s.chain[j - 1]!, s.chain[j]!];
			if (s.cut?.[1] === id) break;
			const seen = q.at + wait + (j - 1) * 900;
			events.push({ type: 'link', t: seen + 300, id, from });
			arrive(id, seen + 900);
		}
	});
	if (s.loss) {
		const { leader, orderAt, at, followers, sham } = s.loss;
		if (!sham) events.push({ type: 'down', t: at, id: leader });
		for (const id of followers) {
			if (!orders) continue;
			events.push({ type: 'told', t: orderAt, id, by: leader });
			const under = sham ? 20_000 : at + 1000 - orderAt;
			const called = { ms: under, act: 'called', goal: 'the call', pace: PACE } as const;
			const after = regroups === null ? horizonMs : regroups - 1000;
			const lost = { ms: sham ? 1 : after, act: 'rest' } as const;
			on(id, { t: orderAt, pieces: [called, lost] });
		}
	}

	const gone = temper.gone && scouts.length > 1 ? { id: scouts[1]!, ...temper.gone } : null;
	const escaped = c.kind === 'getaway' && temper.loses !== false;
	const endMs = escaped ? 60_000 : horizonMs;
	if (gone?.down) events.push({ type: 'down', t: gone.at, id: gone.id });
	for (const id of scouts) {
		const own: Event[] = [];
		if (temper.always) {
			life(id, 0, handoverMs, true, own);
			const cycle = ALWAYS[temper.always];
			for (let [t, k] = [handoverMs, 0]; t < endMs; k++) {
				const { ms, act, goal, pace = 0 } = cycle[k % cycle.length]!;
				own.push({
					type: 'sample',
					t,
					id,
					ms,
					act,
					...(goal ? { goal } : {}),
					moved: (pace * ms) / 1000
				});
				own.push({ type: 'pose', t, id, pose: 'claw up' });
				t += ms;
			}
		} else {
			let t = 0;
			for (const o of overlays.get(id)!.sort((a, b) => a.t - b.t)) {
				if (o.t < t) continue;
				life(id, t, o.t, tends, own);
				t = o.t;
				for (const { ms, act, goal, pace = 0 } of o.pieces) {
					const base: Sample = { type: 'sample', t, id, ms, act, moved: (pace * ms) / 1000 };
					own.push(goal === undefined ? base : { ...base, goal });
					t += ms;
				}
				if (t !== o.t + long(o)) t = o.t + long(o);
			}
			life(id, t, endMs, tends, own);
		}
		events.push(...own);
	}
	for (const { id, role } of s.roster)
		if (role === 'soldier') {
			const ms = s.loss && !s.loss.sham ? s.loss.at : endMs;
			events.push({ type: 'sample', t: 0, id, ms, act: 'rest', moved: 0 });
		}
	if (!axis) {
		const hits = temper.hits ?? (c.kind === 'encounter' ? 2 : 0);
		for (let k = 0; k < hits; k++) {
			const t = 20_000 + k * 1500;
			events.push({ type: 'contact', t, id: 1, sees: true, off: 2.5 });
			events.push({ type: 'hurt', t: t + 500, id: 1, share: 0.1 });
		}
	}
	const until = (id: number) => Math.min(endMs, gone?.id === id ? gone.at : Infinity);
	const cut = events.flatMap((v): Event[] => {
		if (v.type === 'down') return [v];
		if (v.t >= until(v.id)) return [];
		if (v.type !== 'sample' || v.t + v.ms <= until(v.id)) return [v];
		const ms = until(v.id) - v.t;
		return [{ ...v, ms, moved: (v.moved * ms) / v.ms }];
	});
	cut.sort((a, b) => a.t - b.t);
	const digest = sha(JSON.stringify([c.town, c.kind, cut])).slice(0, 16);
	return {
		...{ case: c.id, arm, protocol: protocolHash(), weights: sha(weights), rng: c.rng },
		...{ inputs: stagingHash(s), shared: 'one build' },
		before: `${c.town}/${c.kind}/${c.total}`,
		...{ digest, again: digest, end: escaped ? 'escaped' : 'horizon', endMs },
		...{ roster: s.roster, events: cut }
	};
}

// ---- Whole arms ----

export function stagingsOf(cases: readonly Case[]): ReadonlyMap<string, Staging> {
	return new Map(cases.map((c) => [c.id, stage(c)]));
}
/** `arm` in all of `towns`, of one temper throughout. The mutes are the arm's own doing. */
export function playArm(
	arm: Arm,
	temper: Temper,
	{
		towns = TOWNS_PLAYED,
		sizes = 'primary',
		kinds = KIND_NAMES,
		weights = ARMS[arm].weights
	}: {
		readonly towns?: readonly string[];
		readonly sizes?: 'primary' | 'stress' | readonly Population[];
		readonly kinds?: readonly KindName[];
		readonly weights?: string;
	} = {}
): Encounter[] {
	return casesOf('development', towns, sizes, kinds).map((c) =>
		played(c, stage(c), arm, temper, weights)
	);
}
