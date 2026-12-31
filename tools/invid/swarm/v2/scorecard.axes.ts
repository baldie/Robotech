/**
 * The five scores, each 0 to 1 (#4055, ./scorecard.md has them in words). A score is of one
 * kind in one town at one size: all its variants together, so nothing is worth anything
 * until it has been taken against its own control run.
 *
 * Shares are of who was staged to have the chance, never of who was left or who took it:
 * the dead, the lost and the absent count as having missed it.
 */
import { NUMBERS, type KindName } from './scorecard.plan';
import {
	clamp,
	isNoticing,
	only,
	ramp,
	type Facts,
	type Sample,
	type Spell
} from './scorecard.reduce';
import { settleBy, type Cue } from './scorecard.staging';

export interface Scored {
	readonly score: number;
	/** What it was made of, to publish beside it. */
	readonly parts: Readonly<Record<string, number>>;
	/** Chances there were. */
	readonly of: number;
}
/** One arm's runs of a cell, by variant. */
export type Runs = Readonly<Record<string, Facts>>;

const { calmMs, dwellMs, timely, link, falseMs, settle, repeats, orphan, quiet } = NUMBERS;

const mean = (list: readonly number[]) =>
	list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;
const own = (f: Facts, id: number): readonly Sample[] => f.samples.get(id) ?? [];
const alive = (f: Facts, id: number, t: number) => (f.down.get(id) ?? Infinity) > t;

/** ms of `id`'s stretches from `from` to `to` that `is` holds for. */
function msOf(f: Facts, id: number, from: number, to: number, is: (s: Sample) => boolean): number {
	let sum = 0;
	for (const s of own(f, id))
		if (is(s)) sum += Math.max(0, Math.min(to, s.t + s.ms) - Math.max(from, s.t));
	return sum;
}

/** 0 to 1: how far `id` noticed what there was no reason to. */
const unfounded = (f: Facts, id: number): number =>
	clamp(
		f.spells
			.filter((p) => p.id === id && p.cause === null)
			.reduce((ms, p) => ms + msOf(f, id, p.from, p.to, isNoticing), 0) / falseMs
	);
/** ...over all the Scouts of all of `runs`, the worst run of each counting. */
const unfoundedOf = (...runs: readonly Facts[]): number =>
	mean(runs[0]!.scouts.map((id) => Math.max(...runs.map((f) => unfounded(f, id)))));

/** 0 to 1: how much of the time from when it should be done with `cue` to `until` it was at something else, and alive. */
function done(f: Facts, id: number, cue: Cue, until: number): number {
	const by = settleBy(cue);
	if (!alive(f, id, until - 1)) return 0;
	return 1 - clamp(msOf(f, id, by, until, isNoticing) / (until - by));
}

/** `id`'s own first notice of `cue`, first-hand, if it was in time and lasted. */
const firsthand = (f: Facts, id: number, cue: Cue): Spell | undefined =>
	f.spells.find(
		(p) =>
			p.id === id &&
			p.cause === 'direct' &&
			p.cue === cue.id &&
			p.held >= dwellMs &&
			p.from <= cue.at + timely.lateMs
	);
const prompt = (p: Spell | undefined, at: number) =>
	p ? ramp(p.from - at, timely.soonMs, timely.lateMs) : 0;

// ---- Responsiveness ----

function notice({ cue: run, quiet: still, hidden }: Runs): Scored {
	const cue = run!.staging.cues[0]!;
	const each = cue.witnesses.map((id) => {
		const hit = prompt(firsthand(run!, id, cue), cue.at);
		const wrong = Math.max(unfounded(still!, id), unfounded(hidden!, id));
		return { hit, settled: done(run!, id, cue, run!.horizonMs), right: 1 - wrong };
	});
	const others = unfoundedOf(run!, still!, hidden!);
	return {
		score: mean(each.map((e) => e.hit * e.settled * e.right)) * (1 - others),
		parts: {
			hit: mean(each.map((e) => e.hit)),
			settled: mean(each.map((e) => e.settled)),
			unfounded: others
		},
		of: each.length
	};
}

// ---- Collective behavior ----

function relay({ linked, muted, broken, common }: Runs): Scored {
	const { chain, cues } = linked!.staging;
	const cue = cues[0]!;
	const cut = broken!.staging.chain!.indexOf(broken!.staging.cut![1]);
	/** Whether `id` noticed anything in `f` by the time word should have reached it: then word did nothing for it. */
	const anyway = (f: Facts, id: number) =>
		clamp(msOf(f, id, cue.at, settleBy(cue), isNoticing) / falseMs);
	const heard = (f: Facts, k: number) => {
		const [id, from] = [chain![k]!, chain![k - 1]!];
		const p = f.spells.find(
			(q) =>
				q.id === id &&
				q.cause === 'social' &&
				q.cue === cue.id &&
				q.saw === from &&
				q.held >= dwellMs
		);
		const first =
			p && f.spells.filter((q) => q.id === from && q.from < p.from && q.cue === cue.id).at(-1);
		const soon = p && first ? ramp(p.from - first.from, link.soonMs, link.lateMs) : 0;
		const came =
			!!p &&
			only(f.events, 'arrived').some(
				(v) => v.id === id && v.cue === cue.id && v.t >= p.from && v.t <= settleBy(cue)
			);
		return { soon, came: soon > 0 && came ? 1 : 0 };
	};
	const each = chain!.slice(1).map((id, j) => {
		const { soon, came } = heard(linked!, j + 1);
		const past = j + 1 >= cut;
		return {
			...{ soon, came, settled: done(linked!, id, cue, linked!.horizonMs) },
			without: anyway(muted!, id),
			leaked: past ? anyway(broken!, id) : null
		};
	});
	const others = unfoundedOf(linked!, muted!, broken!);
	const past = each.flatMap((e) => (e.leaked === null ? [] : [e.leaked]));
	return {
		score:
			mean(
				each.map(
					(e) => ((e.soon + e.came) / 2) * e.settled * (1 - e.without) * (1 - (e.leaked ?? 0))
				)
			) *
			(1 - others),
		parts: {
			soon: mean(each.map((e) => e.soon)),
			came: mean(each.map((e) => e.came)),
			settled: mean(each.map((e) => e.settled)),
			without: mean(each.map((e) => e.without)),
			leaked: mean(past),
			/** With the cue in plain sight of them all: put down to each other, and it should not be. */
			common: mean(
				common!.staging
					.chain!.slice(1)
					.map((id) => Number(common!.spells.some((p) => p.id === id && p.cause === 'social')))
			),
			unfounded: others
		},
		of: each.length
	};
}

// ---- Adaptation ----

function falseAlarm({ repeats: run, quiet: still }: Runs): Scored {
	const f = run!;
	const { cues } = f.staging;
	const [first, last, danger] = [cues[0]!, cues[repeats.count - 1]!, cues[repeats.count]!];
	const spent = (id: number, cue: Cue) => msOf(f, id, cue.at, cue.at + repeats.everyMs, isNoticing);
	const each = first.witnesses.map((id) => {
		// Who never noticed the first has nothing to get used to, and no credit for being calm.
		const hit = prompt(firsthand(f, id, first), first.at);
		const [a, b] = [spent(id, first), spent(id, last)];
		return {
			hit,
			used: a > 0 && alive(f, id, last.at + repeats.everyMs) ? clamp(1 - b / a) : 0,
			calm: done(f, id, last, danger.at),
			danger: prompt(firsthand(f, id, danger), danger.at) * done(f, id, danger, f.horizonMs),
			right: 1 - unfounded(still!, id)
		};
	});
	const others = unfoundedOf(f, still!);
	return {
		score:
			mean(each.map((e) => e.hit * ((e.used + e.calm + e.danger) / 3) * e.right)) * (1 - others),
		parts: {
			hit: mean(each.map((e) => e.hit)),
			used: mean(each.map((e) => e.used)),
			calm: mean(each.map((e) => e.calm)),
			danger: mean(each.map((e) => e.danger)),
			unfounded: others
		},
		of: each.length
	};
}

/** When `id` is next at something of its own from `from` on, for `calmMs` together; Infinity if never. */
function backAt(f: Facts, id: number, from: number): number {
	let since = Infinity;
	for (const s of own(f, id)) {
		const end = s.t + s.ms;
		if (end <= from) continue;
		const busy =
			!s.jammed &&
			(s.act === 'tend' || ((s.act === 'rounds' || s.act === 'inspect') && s.moved > 0));
		if (!busy) since = Infinity;
		else {
			since = Math.min(since, Math.max(from, s.t));
			if (end - since >= calmMs) return since;
		}
	}
	return Infinity;
}

function leaderless({ killed, living }: Runs): Scored {
	const { loss } = killed!.staging;
	const { at, orderAt, followers, leader } = loss!;
	const called = (f: Facts, id: number, from: number, to: number) =>
		msOf(f, id, from, to, (s) => s.act === 'called');
	const each = followers.map((id) => {
		const told = only(killed!.events, 'told').some(
			(v) => v.id === id && v.by === leader && v.t >= orderAt && v.t <= at
		);
		const followed = told && called(killed!, id, orderAt, at) >= dwellMs;
		// It has to be the loss that ended it: with the leader alive it is still at it.
		const kept = called(living!, id, at, at + orphan.graceMs) >= dwellMs;
		const over = at + orphan.graceMs;
		const letGo = called(killed!, id, over, killed!.horizonMs) <= dwellMs;
		const back = alive(killed!, id, at + orphan.lateMs)
			? ramp(backAt(killed!, id, at) - at, orphan.soonMs, orphan.lateMs)
			: 0;
		return { followed: Number(followed && kept), back: letGo ? back : 0 };
	});
	const others = unfoundedOf(killed!, living!);
	return {
		score: mean(each.map((e) => e.followed * e.back)) * (1 - others),
		parts: {
			followed: mean(each.map((e) => e.followed)),
			back: mean(each.map((e) => e.back)),
			unfounded: others
		},
		of: each.length
	};
}

// ---- Biological plausibility, by proxy ----

/** One Scout's own life in a quiet run: plants and places, of all the time there was. */
function lifeOf(f: Facts, id: number) {
	const minutes = f.horizonMs / 60_000;
	const list = own(f, id);
	let [tend, at, moods] = [0, 0, 0];
	let was: Sample | undefined;
	for (const s of list) {
		const on = was?.act === s.act && was.goal === s.goal;
		if (was && !on) moods++;
		// One visit to a plant counts for so long, however long it stays.
		at = s.act !== 'tend' ? 0 : on ? at : 0;
		if (s.act === 'tend') tend += Math.max(0, Math.min(s.ms, quiet.visitMs - at));
		at += s.ms;
		was = s;
	}
	const seen = new Map<string, number>();
	let places = 0;
	for (const v of only(f.events, 'visit')) {
		if (v.id !== id) continue;
		// To and fro between two is not going places.
		if (v.t - (seen.get(v.place) ?? -Infinity) >= 60_000) places++;
		seen.set(v.place, v.t);
	}
	const lived = Math.max(1, Math.min(f.endMs, f.down.get(id) ?? Infinity));
	const aimless = msOf(f, id, 0, f.endMs, (s) => s.act === 'none' || !!s.jammed) / lived;
	return {
		tends: clamp(tend / f.horizonMs / quiet.tend),
		explores: clamp(places / minutes / quiet.places),
		steady:
			ramp(moods / (lived / 60_000), quiet.switches.fair, quiet.switches.worst) *
			(1 - clamp(aimless))
	};
}

function watch({ quiet: still, stirred }: Runs): Scored {
	const lives = still!.scouts.map((id) => ({ id, ...lifeOf(still!, id) }));
	const activity = mean(lives.map((l) => ((l.tends + l.explores) / 2) * l.steady));
	const steady = mean(lives.map((l) => l.steady));
	const f = stirred!;
	const { cues } = f.staging;
	// Nobody can say beforehand who will be near, so the chance is the cue's: that
	// somebody who sensed it took it up, and that all who did were over it in time.
	const each = cues.map((cue, k) => {
		const sensed = only(f.events, 'exposure').filter((v) => v.cue === cue.id);
		const took = f.spells.filter((p) => p.cue === cue.id && p.held >= dwellMs);
		const first = took.find((p) => p.cause === 'direct');
		const from = sensed.find((v) => v.id === first?.id)?.t ?? cue.at;
		const until = cues[k + 1]?.at ?? f.horizonMs;
		return {
			linked: prompt(first, from),
			settled: mean([...new Set(took.map((p) => p.id))].map((id) => done(f, id, cue, until)))
		};
	});
	const others = unfoundedOf(still!, f);
	const linked = mean(each.map((e) => e.linked * e.settled));
	return {
		score: ((activity + linked * steady) / 2) * (1 - others),
		parts: { activity, linked, steady, unfounded: others },
		of: lives.length + each.length
	};
}

// ---- Competence ----

function reachPatch({ open, shut }: Runs): Scored {
	const cue = open!.staging.cues[0]!;
	/** Of all the time there was: stuck, aimless or dead. */
	const wasted = (f: Facts) =>
		mean(
			f.scouts.map((id) => {
				const idle = msOf(f, id, 0, f.endMs, (s) => s.act === 'none' || !!s.jammed);
				const dead = f.horizonMs - Math.min(f.endMs, f.down.get(id) ?? Infinity);
				return clamp((idle + dead) / f.horizonMs);
			})
		);
	const took = (f: Facts) => {
		const spells = f.spells.filter((p) => p.cue === cue.id && p.held >= dwellMs);
		return {
			first: spells.find((p) => p.cause === 'direct'),
			settled: mean(
				[...new Set(spells.map((p) => p.id))].map((id) => done(f, id, cue, f.horizonMs))
			)
		};
	};
	const [a, b] = [took(open!), took(shut!)];
	// One of them getting there is the job done: more of them there is not more of it.
	const got = only(open!.events, 'arrived')
		.map((v) => ({ v, p: open!.spells.find((p) => p.id === v.id && p.cue === cue.id) }))
		.find(({ v, p }) => p && p.from <= v.t);
	const soon = cue.at + timely.soonMs + ((settle.detour * cue.nearM) / settle.pace) * 1000;
	const arrived = got ? ramp(got.v.t, soon, Math.max(soon + 1, settleBy(cue))) : 0;
	const walked = got
		? own(open!, got.v.id)
				.filter((s) => s.t >= got.p!.from && s.t < got.v.t)
				.reduce((m, s) => m + s.moved, 0)
		: 0;
	const direct = got ? clamp(cue.nearM / Math.max(walked, 1e-6)) : 0;
	const thrift = 1 - wasted(open!);
	const gaveUp = prompt(b.first, cue.at) * b.settled * (1 - wasted(shut!));
	const others = unfoundedOf(open!, shut!);
	return {
		score: ((arrived * a.settled * ((direct + thrift) / 2) + gaveUp) / 2) * (1 - others),
		parts: { arrived, direct, thrift, settled: a.settled, gaveUp, unfounded: others },
		of: 2
	};
}

const SCORERS: Partial<Record<KindName, (runs: Runs) => Scored>> = {
	...{ notice, relay, falseAlarm, leaderless, watch },
	reach: reachPatch
};
/** What `runs`, every variant of one cell, come to. Null for a kind with a player in it: that is never scored. */
export const scoreOf = (kind: KindName, runs: Runs): Scored | null => SCORERS[kind]?.(runs) ?? null;
