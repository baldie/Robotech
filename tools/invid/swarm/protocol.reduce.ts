/**
 * One encounter's events, as measures (#3499, ./protocol.md). Pure: the runner
 * (#3501) and its adapter (#3504) make the events; this trusts them only as far
 * as it can check, and what it cannot credit it charges as unproductive.
 *
 * The adapter knows where the quarry truly is; a Scout does not. So every goal
 * here is the Scout's own, and a contact has to say that the Scout saw it.
 */
import { ARMS, NUMBERS, protocolHash, type Arm, type Case } from './protocol';

/** A stretch of one Invid's time: what it was about, and for which goal. */
export interface Sample {
	readonly type: 'sample';
	/** When it starts and how long it is, ms. */
	readonly t: number;
	readonly ms: number;
	readonly id: number;
	/** Going somewhere, clawing, looking about, bent over a plant, stopped by a call, or none of these. */
	readonly act: 'move' | 'claw' | 'look' | 'tend' | 'called' | 'none';
	/** Its own goal: one name for a place all encounter long, and one for the quarry. */
	readonly goal?: string;
	/** Metres of its own legal route left to the goal at the end of the stretch. */
	readonly left?: number;
	/** Metres the goal's own moving has added to that since the encounter began; 0 for what stays put. */
	readonly fled?: number;
	/** It wanted to move, and another Invid's body kept it from it. */
	readonly jammed?: true;
}

export type Event =
	| Sample
	/** Its claw went up at a quarry in reach. `route`: the name of the way it came. */
	| {
			readonly type: 'contact';
			readonly t: number;
			readonly id: number;
			/** It saw the quarry itself at that moment. */
			readonly sees: boolean;
			/** Metres to the quarry, and the way it came at it from (radians). */
			readonly off: number;
			readonly bearing: number;
			readonly route: string;
			/** It was on an order's way round: a programmed flank. */
			readonly ordered: boolean;
	  }
	| { readonly type: 'down'; readonly t: number; readonly id: number }
	/** The quarry was hurt by this much. */
	| { readonly type: 'hurt'; readonly t: number; readonly id: number; readonly amount: number }
	/** It went for a lure, or was itself again after one. */
	| { readonly type: 'lured'; readonly t: number; readonly id: number }
	| { readonly type: 'recovered'; readonly t: number; readonly id: number }
	/** The runner's own checks: it acted on what it could not sense, or did what its body cannot. */
	| {
			readonly type: 'leak' | 'illegal';
			readonly t: number;
			readonly id: number;
			readonly what: string;
	  };

/** One encounter as one arm played it. */
export interface Encounter {
	readonly case: string;
	readonly arm: Arm;
	/** `protocolHash()` of the plan it was run by. */
	readonly protocol: string;
	/** The vector's checksum; null for what ships. */
	readonly weights: string | null;
	readonly rng: number;
	/** Hashes of the script's inputs, and of the settings all arms share: plant bookkeeping, separation, the build. */
	readonly inputs: string;
	readonly shared: string;
	/** The run's trajectory, and that of the same run played again. */
	readonly digest: string;
	readonly again: string;
	/** `cleared`: every Invid is down. `timeout`: the runner gave up, so there is no result. */
	readonly end: 'horizon' | 'cleared' | 'escaped' | 'timeout';
	readonly endMs: number;
	readonly roster: readonly { readonly id: number; readonly role: 'scout' | 'soldier' }[];
	readonly events: readonly Event[];
}

/** What an encounter came to. Scouts only, unless it says otherwise. */
export interface Measures {
	readonly scouts: number;
	readonly leaders: number;
	/** Scout-ms played, and the ms lost to Scouts being down. */
	readonly liveMs: number;
	readonly deadMs: number;
	/** Primary: when the first Scout made contact; the horizon if none did (`contact` false). */
	readonly firstMs: number;
	readonly contact: boolean;
	/** Primary: the share of all the Scouts there were at the start that made contact. */
	readonly many: number;
	/** Primary: Scout-ms not productive, of `scouts` × the horizon, so time dead or after an early end is in it. */
	readonly unproductiveMs: number;
	/** The same while alive alone, a share of `liveMs`. */
	readonly idleShare: number;
	/** 0 to 1, by `FITNESS.weights`' three names. */
	readonly terms: { readonly soon: number; readonly many: number; readonly productive: number };

	// Reported on their own.
	readonly attempts: number;
	readonly leaderContacts: number;
	readonly casualties: number;
	readonly hurt: number;
	readonly hurtPerLiveMin: number;
	readonly jammed: number;
	/** 0 (all from one side) to 1 (from all round), over each Scout's first contact; null under two. */
	readonly spread: number | null;
	readonly routes: number;
	/** First contacts made on an order's way round. */
	readonly ordered: number;
	readonly cleared: boolean;
	readonly escaped: boolean;
	/** The share of the Scouts that went for the lure, and ms each of those took to be over it (the end, if it was not). */
	readonly drawn: number;
	readonly recoveryMs: number | null;
}

export interface Reduced {
	/** Any of these, and the run counts for nothing. */
	readonly faults: readonly string[];
	/** Null with a fault, or a timeout. */
	readonly measures: Measures | null;
}

const { horizonMs, productive, reach, tickMs } = NUMBERS;

/** How much of one Scout's time, ms, was productive. `samples` in order; `claws` when each of its legal contacts began. */
function credit(samples: readonly Sample[], claws: readonly number[]): number {
	/** The nearest it has been to each goal, by its own walking; and how far it has come to it. */
	const best = new Map<string, number>();
	const came = new Map<string, number>();
	const spent = new Map<string, number>();
	/** `ms`, or what is left of an allowance of `most`. */
	const allowed = (key: string, ms: number, most: number) => {
		const had = spent.get(key) ?? 0;
		const now = Math.min(ms, most - had);
		spent.set(key, had + now);
		return now;
	};
	let sum = 0;
	for (const s of samples) {
		const goal = s.goal ?? '';
		if (s.act === 'move' && s.goal !== undefined && s.left !== undefined) {
			const at = s.left - (s.fled ?? 0);
			const was = best.get(goal);
			// The first word of a goal only says how far it is. After that only new
			// ground counts, so going back and forth, or from goal to goal, earns nothing.
			const gain = was === undefined ? 0 : Math.max(0, was - at);
			best.set(goal, Math.min(was ?? at, at));
			came.set(goal, (came.get(goal) ?? 0) + gain);
			sum += Math.min(s.ms, (gain / productive.pace) * 1000);
		} else if (s.act === 'claw') {
			// Legal contacts are at least a cycle apart, so these never overlap.
			for (const t of claws)
				sum += Math.max(0, Math.min(s.t + s.ms, t + productive.clawMs) - Math.max(s.t, t));
		} else if (s.act === 'called') {
			sum += allowed('called', s.ms, productive.calledMs);
		} else if (s.act === 'look' || s.act === 'tend') {
			if ((came.get(goal) ?? 0) < productive.came) continue;
			const most = s.act === 'look' ? productive.lookMs : productive.tendMs;
			sum += allowed(`${s.act} ${goal}`, s.ms, most);
		}
	}
	return sum;
}

/** Everything about `e` that makes it no fair result for `c`. */
function faultsOf(c: Case, e: Encounter): string[] {
	const faults: string[] = [];
	const bad = (what: string) => void faults.push(what);
	if (e.case !== c.id) bad(`it is ${e.case}, not ${c.id}`);
	if (e.protocol !== protocolHash()) bad('it was played by another protocol');
	if (e.rng !== c.rng) bad('another random stream');
	if ((ARMS[e.arm].weights === 'none') !== (e.weights === null)) bad(`wrong weights for ${e.arm}`);
	if (e.digest !== e.again) bad('not deterministic: played again, it went another way');

	const ids = new Set(e.roster.map((r) => r.id));
	if (ids.size !== e.roster.length) bad('one Invid is on the roster twice');
	const leaders = e.roster.filter((r) => r.role === 'soldier').length;
	if (leaders !== c.leaders || e.roster.length !== c.total)
		bad(`${e.roster.length} Invid, ${leaders} of them Soldiers, not ${c.total} and ${c.leaders}`);

	if (!(e.endMs >= 0 && e.endMs <= horizonMs + tickMs)) bad('it ends outside the horizon');
	if (e.end === 'horizon' && e.endMs < horizonMs - tickMs) bad('it stopped before the horizon');

	const downAt = new Map<number, number>();
	for (const v of e.events) {
		if (v.type !== 'down') continue;
		if (downAt.has(v.id)) bad(`${v.id} went down twice`);
		else downAt.set(v.id, v.t);
	}
	if (e.end === 'cleared' && downAt.size !== ids.size) bad('cleared, with some still up');

	const until = new Map<number, number>();
	const clawed = new Map<number, number>();
	let last = 0;
	for (const v of e.events) {
		const who = `${v.type} of ${v.id} at ${v.t}`;
		if (Object.values(v).some((n) => typeof n === 'number' && !Number.isFinite(n))) {
			bad(`${who}: not a number`);
			continue;
		}
		if (!ids.has(v.id)) bad(`${who}: nobody of that name`);
		if (v.t < last) bad(`${who}: out of order`);
		last = Math.max(last, v.t);
		const to = v.type === 'sample' ? v.t + v.ms : v.t;
		if (v.t < 0 || to > e.endMs + tickMs) bad(`${who}: outside the encounter`);
		if (to > (downAt.get(v.id) ?? Infinity) + tickMs) bad(`${who}: it was down`);
		if (v.type === 'leak' || v.type === 'illegal') bad(`${who}: ${v.what}`);
		if (v.type === 'hurt' && v.amount < 0) bad(`${who}: less than nothing`);
		if (v.type === 'sample') {
			if (v.ms <= 0) bad(`${who}: no time at all`);
			// Two of one Invid's stretches at once would pay it twice.
			if (v.t < (until.get(v.id) ?? 0) - 1e-6) bad(`${who}: two at once`);
			until.set(v.id, to);
		}
		if (v.type === 'contact') {
			if (!v.sees) bad(`${who}: it did not see the quarry`);
			if (v.off < 0 || v.off > reach + 1e-6) bad(`${who}: out of reach`);
			if (v.t < (clawed.get(v.id) ?? -Infinity) + productive.clawMs - tickMs)
				bad(`${who}: its claw was not back yet`);
			clawed.set(v.id, v.t);
			if (c.role === 'negative') bad(`${who}: there is no way there`);
		}
	}
	return faults;
}

/** `list` by whose each is. */
function byId<T extends { readonly id: number }>(list: readonly T[]): ReadonlyMap<number, T[]> {
	const by = new Map<number, T[]>();
	for (const v of list) {
		const own = by.get(v.id);
		if (own) own.push(v);
		else by.set(v.id, [v]);
	}
	return by;
}
const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);

/** `e`, played for `c`. */
export function reduce(c: Case, e: Encounter): Reduced {
	const faults = faultsOf(c, e);
	if (faults.length || e.end === 'timeout') return { faults, measures: null };
	const scouts = e.roster.filter((r) => r.role === 'scout').map((r) => r.id);
	const isScout = new Set(scouts);
	const own = e.events.filter((v) => isScout.has(v.id));
	const of = <T extends Event['type']>(type: T) =>
		own.filter((v): v is Extract<Event, { type: T }> => v.type === type);

	const contacts = of('contact');
	const first = new Map<number, (typeof contacts)[number]>();
	for (const v of contacts) if (!first.has(v.id)) first.set(v.id, v);
	const firsts = [...first.values()];
	const samples = of('sample');

	const downs = of('down');
	const deadMs = sum(downs.map((v) => Math.max(0, e.endMs - v.t)));
	const liveMs = scouts.length * e.endMs - deadMs;
	const [stretches, claws] = [byId(samples), byId(contacts)];
	const credited = sum(
		scouts.map((id) =>
			credit(
				stretches.get(id) ?? [],
				(claws.get(id) ?? []).map((v) => v.t)
			)
		)
	);
	const allMs = scouts.length * horizonMs;
	const good = Math.min(credited, allMs);
	const firstMs = Math.min(horizonMs, firsts[0]?.t ?? horizonMs);
	const many = firsts.length / scouts.length;
	const hurt = sum(of('hurt').map((v) => v.amount));

	const lured = new Map<number, number>();
	for (const v of of('lured')) if (!lured.has(v.id)) lured.set(v.id, v.t);
	const over = [...lured].map(
		([id, t]) => (of('recovered').find((v) => v.id === id && v.t >= t)?.t ?? e.endMs) - t
	);
	const mean = Math.hypot(
		sum(firsts.map((v) => Math.cos(v.bearing))),
		sum(firsts.map((v) => Math.sin(v.bearing)))
	);
	return {
		faults,
		measures: {
			scouts: scouts.length,
			leaders: e.roster.length - scouts.length,
			liveMs,
			deadMs,
			firstMs,
			contact: firsts.length > 0,
			many,
			unproductiveMs: allMs - good,
			idleShare: liveMs > 0 ? Math.max(0, liveMs - good) / liveMs : 0,
			terms: { soon: 1 - firstMs / horizonMs, many, productive: good / allMs },
			attempts: contacts.length,
			leaderContacts: e.events.filter((v) => v.type === 'contact' && !isScout.has(v.id)).length,
			casualties: downs.length,
			hurt,
			hurtPerLiveMin: liveMs > 0 ? hurt / (liveMs / 60_000) : 0,
			jammed: liveMs > 0 ? sum(samples.map((s) => (s.jammed ? s.ms : 0))) / liveMs : 0,
			spread: firsts.length > 1 ? 1 - mean / firsts.length : null,
			routes: new Set(firsts.map((v) => v.route)).size,
			ordered: firsts.filter((v) => v.ordered).length,
			cleared: e.end === 'cleared',
			escaped: e.end === 'escaped',
			drawn: lured.size / scouts.length,
			recoveryMs: over.length ? sum(over) / over.length : null
		}
	};
}
