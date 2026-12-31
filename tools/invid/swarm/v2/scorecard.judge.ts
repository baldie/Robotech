/**
 * What an arm's runs come to, and what two arms' come to side by side (#4055,
 * ./scorecard.md). A town is one sample, however much was played in it. Neither gives a
 * number while a planned run is missing.
 */
import { seeded } from '../../../../src/core/breach/random';
import { estimate as overTowns } from '../protocol.judge';
import { scoreOf, type Runs, type Scored } from './scorecard.axes';
import { manifestFaults, type Manifest } from './scorecard.manifest';
import {
	ARMS,
	AXES,
	BARS,
	BOOTSTRAP,
	casesOf,
	cellOf,
	CONTRASTS,
	planOf,
	TOWNS,
	type Arm,
	type Axis,
	type Case,
	type ContrastName,
	type Split
} from './scorecard.plan';
import { reduce, type Encounter, type Facts, type Guard } from './scorecard.reduce';
import { stagingFaults, stagingHash, type Staging } from './scorecard.staging';

const mean = (list: readonly number[]) =>
	list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;
function groups<T>(list: readonly T[], key: (t: T) => string): ReadonlyMap<string, T[]> {
	const by = new Map<string, T[]>();
	for (const t of list) by.set(key(t), [...(by.get(key(t)) ?? []), t]);
	return by;
}

// ---- One arm ----

/** One kind in one town at one size, as an arm played it. */
interface Cell {
	readonly town: string;
	readonly kind: Case['kind'];
	readonly total: number;
	readonly scored: Scored | null;
	/** For a kind with a player: what the guardrails read. */
	readonly guard: Guard | null;
	/** The world at the handover, the same in every arm. */
	readonly before: string;
}
export interface Card {
	readonly arm: Arm;
	/** Null: something is missing, and there is no score to be had from the rest. */
	readonly composite: number | null;
	readonly axes: Readonly<Partial<Record<Axis, number>>>;
	readonly cells: readonly Cell[];
	readonly planned: number;
	readonly missing: readonly string[];
	readonly broken: readonly string[];
	readonly hard: readonly string[];
	readonly weights: string | null;
	readonly shared: readonly string[];
	/** Share of its runs that were made twice. */
	readonly audited: number;
}
export type Stagings = ReadonlyMap<string, Staging>;

/** The mean over kinds of the mean over sizes: a kind played at more sizes counts no more. */
function axisOf(cells: readonly Cell[], axis: Axis): number | null {
	const own = cells.filter((c) => planOf(c.kind).axis === axis);
	const kinds = [...groups(own, (c) => c.kind).values()];
	return kinds.length ? mean(kinds.map((k) => mean(k.map((c) => c.scored!.score)))) : null;
}
const compositeOf = (cells: readonly Cell[]) =>
	mean(AXES.map((a) => axisOf(cells, a)).filter((n) => n !== null));
/** `f` of each town, by the towns' names in order. */
const byTown = (cells: readonly Cell[], f: (own: readonly Cell[]) => number) =>
	new Map(
		[...groups(cells, (c) => c.town)]
			.sort(([a], [b]) => (a < b ? -1 : 1))
			.map(([t, own]) => [t, f(own)] as const)
	);

/** All of `cases`, as `arm` played them. */
export function cardOf(
	arm: Arm,
	cases: readonly Case[],
	stagings: Stagings,
	encounters: readonly Encounter[]
): Card {
	const missing: string[] = [];
	const broken: string[] = [];
	const hard: string[] = [];
	const own = encounters.filter((e) => e.arm === arm);
	const by = new Map<string, Encounter>();
	for (const e of own) {
		if (by.has(e.case)) broken.push(`${arm} ${e.case}: there are two of it`);
		by.set(e.case, e);
	}
	const facts = new Map<string, Facts>();
	/** Whose trajectory each is: one run told as another town's or kind's would be a sample made of nothing. */
	const seen = new Map<string, string>();
	for (const c of cases) {
		const e = by.get(c.id);
		const s = stagings.get(c.id);
		const say = (list: string[], what: string) => list.push(`${arm} ${c.id}: ${what}`);
		if (!e || !s) {
			say(missing, e ? 'nobody staged it' : 'not played');
			continue;
		}
		const unfair = stagingFaults(c, s);
		for (const f of unfair) say(broken, `staged badly: ${f}`);
		const got = reduce(c, s, e);
		for (const f of got.hard) say(hard, f);
		for (const f of got.broken) say(broken, f);
		if (got.facts && !unfair.length) facts.set(c.id, got.facts);
		const site = `${c.town}/${c.kind}`;
		const was = seen.get(e.digest);
		if (was !== undefined && was !== site) say(broken, `the same run as ${was}'s`);
		seen.set(e.digest, site);
	}
	const played = cases.flatMap((c) => by.get(c.id) ?? []);
	const tables = [...new Set(played.map((e) => e.weights))];
	if (tables.length > 1) broken.push(`${arm}: ${tables.length} tables of weights`);
	const cells = [...groups(cases, cellOf)].flatMap(([name, list]): Cell[] => {
		const runs: Record<string, Facts> = {};
		for (const c of list) {
			const f = facts.get(c.id);
			if (f) runs[c.variant] = f;
		}
		if (!planOf(list[0]!.kind).variants.every((v) => runs[v])) {
			// Said already if a run of it is at fault; a cell asked for without its controls is not.
			if (Object.keys(runs).length === list.length)
				missing.push(`${arm} ${name}: not all its variants`);
			return [];
		}
		const before = new Set(list.map((c) => by.get(c.id)!.before));
		if (before.size > 1) broken.push(`${arm} ${name}: its runs did not begin alike`);
		const { town, kind, total } = list[0]!;
		return [
			{
				...{ town, kind, total, scored: scoreOf(kind, runs as Runs) },
				guard: planOf(kind).axis ? null : runs[list[0]!.variant]!.guard,
				before: [...before][0]!
			}
		];
	});
	const whole = !missing.length && !broken.length && cases.length > 0;
	const axes = whole
		? Object.fromEntries(
				AXES.flatMap((a) => {
					const towns = [...byTown(cells, (o) => axisOf(o, a) ?? NaN).values()];
					return towns.some(Number.isNaN) ? [] : [[a, mean(towns)]];
				})
			)
		: {};
	return {
		...{ arm, cells, missing, broken, hard, axes, planned: cases.length },
		composite:
			whole && Object.keys(axes).length ? mean([...byTown(cells, compositeOf).values()]) : null,
		weights: tables[0] ?? null,
		shared: [...new Set(played.map((e) => e.shared))],
		audited: played.length ? mean(played.map((e) => Number(e.again !== null))) : 0
	};
}

// ---- Ranges ----

export interface Range {
	readonly mean: number;
	readonly low: number;
	readonly high: number;
	readonly towns: number;
}
/**
 * The mean over towns with its 95% range: the wider end, on each side, of a t range and of
 * whole towns drawn again with a fixed seed. Drawing alone is too narrow for a dozen towns.
 * `towns` is put in order by name first, so the order runs came back in changes nothing.
 */
export function rangeOf(towns: ReadonlyMap<string, number>): Range {
	const list = [...towns].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, d]) => d);
	const t = overTowns(list);
	if (list.length < 2) return t;
	const rnd = seeded(BOOTSTRAP.seed);
	const draws = Array.from({ length: BOOTSTRAP.draws }, () => {
		let sum = 0;
		for (let k = 0; k < list.length; k++) sum += list[Math.floor(rnd() * list.length)]!;
		return sum / list.length;
	}).sort((a, b) => a - b);
	const at = (share: number) => draws[Math.round(share * (draws.length - 1))]!;
	return { ...t, low: Math.min(t.low, at(0.025)), high: Math.max(t.high, at(0.975)) };
}

// ---- Two arms ----

export type Outcome =
	/** A gain worth having is shown, nothing that must be kept is lost, and it is no harder or easier. */
	| 'positive'
	/** A gain worth having is ruled out, or a loss is shown. */
	| 'negative'
	/** Neither is shown, or the runs are not whole and matched. */
	| 'inconclusive'
	/** The arm put forward did what no arm may. */
	| 'rejected'
	/** A comparison that has no verdict to give. */
	| 'described';

interface Delta {
	readonly control: number;
	readonly treatment: number;
	readonly delta: Range;
}
export interface Verdict {
	readonly contrast: ContrastName;
	readonly split: Split;
	readonly outcome: Outcome;
	readonly why: readonly string[];
	/** Whether a difference can be put down to the one thing that was changed. */
	readonly cause: boolean;
	readonly planned: number;
	readonly missing: number;
	/** Null with nothing whole to compare. */
	readonly gain: Delta | null;
	readonly axes: Readonly<Partial<Record<Axis, Delta>>>;
	/** Absent where no player was in it. */
	readonly guards: Readonly<Partial<Record<keyof Guard, Delta>>>;
	/** The composite's difference at each size, over the kinds that have it. Never judged. */
	readonly sizes: readonly { readonly total: number; readonly gain: Range }[];
}

export interface Played {
	readonly split: Split;
	readonly towns: readonly string[];
	readonly stagings: Stagings;
	/** Every arm's, those of other comparisons and past the live cap too. */
	readonly encounters: readonly Encounter[];
	/** What a protected split is held to; development wants none. */
	readonly manifest?: Manifest;
}

/** The cases each side of `name` has to have played. */
export function sidesOf(name: ContrastName, split: Split, towns: readonly string[]) {
	const { kinds, swap } = CONTRASTS[name];
	const side = (which: 'control' | 'treatment') =>
		casesOf(split, towns, swap ? [swap[which]] : 'primary', kinds);
	return { control: side('control'), treatment: side('treatment') };
}

export function judge(name: ContrastName, played: Played): Verdict {
	const { split, towns, stagings, encounters, manifest } = played;
	const contrast = CONTRASTS[name];
	const { rule, swap } = contrast;
	const sides = sidesOf(name, split, towns);
	const was = cardOf(contrast.control, sides.control, stagings, encounters);
	const now = cardOf(contrast.treatment, sides.treatment, stagings, encounters);
	const short: string[] = [];

	// The towns: as many as were settled on, no other, and not one twice.
	if (new Set(towns).size !== towns.length) short.push('a town twice');
	if (towns.length !== TOWNS.played[split])
		short.push(`${towns.length} towns, not ${TOWNS.played[split]}`);
	if (split !== 'development') {
		if (!manifest) short.push('no manifest');
		else {
			short.push(...manifestFaults(manifest, 'picked'));
			if (JSON.stringify(manifest.played?.[split]) !== JSON.stringify(towns))
				short.push('not the towns that were settled on');
			for (const c of [...sides.control, ...sides.treatment]) {
				const s = stagings.get(c.id);
				if (s && manifest.stagings?.[c.id] !== stagingHash(s))
					short.push(`${c.id}: not staged as it was locked`);
			}
			const artifact = [was, now].filter((c) => ARMS[c.arm].weights === 'artifact');
			if (artifact.some((c) => c.weights !== null && c.weights !== manifest.artifact))
				short.push('not the table that was locked');
		}
	}
	const planned = sides.control.length + sides.treatment.length;
	const missing = [...was.missing, ...now.missing];
	if (missing.length)
		short.push(`${missing.length} of ${planned} runs missing, ${missing[0]} first`);
	short.push(...was.broken, ...now.broken);
	const mine = new Set([was.arm, now.arm]);
	const known = new Set(
		[
			...casesOf(split, towns),
			...casesOf(split, towns, 'stress'),
			...Object.values(CONTRASTS).flatMap((c) =>
				c.swap ? casesOf(split, towns, [c.swap.control, c.swap.treatment], c.kinds) : []
			)
		].map((c) => c.id)
	);
	const stray = encounters.find((e) => mine.has(e.arm) && !known.has(e.case));
	if (stray) short.push(`${stray.case}: nobody planned it`);

	// The pairs.
	if (new Set([...was.shared, ...now.shared]).size > 1) short.push('other shared settings');
	if (!swap) {
		const control = new Map(sides.control.map((c, k) => [c.id, k]));
		if (sides.treatment.some((c) => !control.has(c.id))) short.push('the sides differ');
		const begun = new Map(was.cells.map((c) => [cellOfCell(c), c.before]));
		for (const c of now.cells)
			if ((begun.get(cellOfCell(c)) ?? c.before) !== c.before)
				short.push(`${cellOfCell(c)}: the arms did not begin alike`);
	}
	if (
		ARMS[was.arm].weights === ARMS[now.arm].weights &&
		was.weights !== null &&
		now.weights !== null &&
		was.weights !== now.weights
	)
		short.push('the two have other weights');
	for (const c of [was, now])
		if (c.planned && c.audited < BARS.audited)
			short.push(`${c.arm}: too few of its runs made twice`);

	const whole = was.composite !== null && now.composite !== null;
	const compare = (
		f: (own: readonly Cell[]) => number | null,
		own: (c: Cell) => boolean = () => true
	): Delta => {
		const [a, b] = [was, now].map((c) => byTown(c.cells.filter(own), (o) => f(o) ?? 0));
		const delta = new Map([...b!].map(([t, n]) => [t, n - a!.get(t)!]));
		return {
			control: mean([...a!.values()]),
			treatment: mean([...b!.values()]),
			delta: rangeOf(delta)
		};
	};
	const gain = whole ? compare(compositeOf) : null;
	const axes: Partial<Record<Axis, Delta>> = {};
	const guards: Partial<Record<keyof Guard, Delta>> = {};
	if (whole) {
		for (const a of AXES)
			if (now.cells.some((c) => planOf(c.kind).axis === a)) axes[a] = compare((o) => axisOf(o, a));
		if (now.cells.some((c) => c.guard))
			for (const g of Object.keys(BARS.guard) as (keyof Guard)[])
				guards[g] = compare(
					// Every kind the same, then every size.
					(o) =>
						mean(
							[...groups(o, (c) => c.kind).values()].map((k) => mean(k.map((c) => c.guard![g])))
						),
					(c) => c.guard !== null
				);
	}
	const sizes = whole
		? [...new Set(now.cells.filter((c) => c.scored).map((c) => c.total))]
				.sort((a, b) => a - b)
				.map((total) => ({
					total,
					gain: compare(compositeOf, (c) => c.scored !== null && c.total === total).delta
				}))
		: [];

	const decide = (): readonly [Outcome, readonly string[]] => {
		if (now.hard.length) return ['rejected', now.hard];
		if (was.hard.length) return ['inconclusive', was.hard];
		if (short.length || !gain) return ['inconclusive', short];
		if (rule === 'describe') return ['described', ['two bodies differ, so it shows no cause']];
		const d = gain.delta;
		if (rule !== 'bar') {
			if (d.high <= 0) return ['negative', ['no gain']];
			if (d.low <= 0) return ['inconclusive', ['no gain is shown']];
			if (rule === 'social') {
				const leaks = byTown(now.cells, (o) => mean(o.map((c) => c.scored!.parts.leaked!)));
				if (rangeOf(leaks).high > BARS.leaked)
					return ['inconclusive', ['those past the broken link noticed all the same']];
			}
			return ['positive', []];
		}
		const lost = AXES.filter((a) => (axes[a]?.delta.high ?? 0) < -BARS.axis);
		if (lost.length) return ['negative', lost.map((a) => `${a} is worse`)];
		const names = Object.keys(guards) as (keyof Guard)[];
		const out = names.filter((g) => {
			const { low, high } = guards[g]!.delta;
			return low > BARS.guard[g] || high < -BARS.guard[g];
		});
		if (out.length) return ['negative', out.map((g) => `${g}: another difficulty`)];
		if (d.high < BARS.gain) return ['negative', ['a gain worth having is ruled out']];
		const unsure: string[] = [];
		if (d.mean < BARS.gain || d.low <= 0) unsure.push('no gain worth having is shown');
		for (const a of AXES)
			if ((axes[a]?.delta.mean ?? 0) < -BARS.axis) unsure.push(`${a} may be worse`);
		for (const g of names) {
			const { low, high } = guards[g]!.delta;
			if (low < -BARS.guard[g] || high > BARS.guard[g])
				unsure.push(`${g}: maybe another difficulty`);
		}
		return unsure.length ? ['inconclusive', unsure] : ['positive', []];
	};
	const [outcome, why] = decide();
	return {
		...{ contrast: name, split, outcome, why, cause: contrast.cause },
		...{ planned, missing: missing.length, gain, axes, guards, sizes }
	};
}
const cellOfCell = (c: Cell) => `${c.town}/${c.kind}/${c.total}`;

/**
 * What may be said. `better` and `social` stand alone; `learned` needs both a better one
 * and the search to have made it so. `proposes` is no default change: that is David's.
 * A high composite says nothing of emergence, and nor does this.
 */
export function claims(v: { overall: Verdict; learning: Verdict; social: Verdict }) {
	for (const [name, one] of Object.entries(v))
		if (one.contrast !== name) throw new Error(`${one.contrast} given for ${name}`);
	const splits = new Set([v.overall.split, v.learning.split, v.social.split]);
	if (splits.size > 1) throw new Error('verdicts from different splits');
	const yes = (one: Verdict) => one.outcome === 'positive';
	const better = yes(v.overall);
	return {
		better,
		learned: better && yes(v.learning),
		social: yes(v.social),
		proposes: better && (v.overall.split === 'final' || v.overall.split === 'reserve')
	};
}

/** What must be one and the same run in two arms, and is not. */
export function parity(cases: readonly Case[], encounters: readonly Encounter[]): string[] {
	const by = new Map(encounters.map((e) => [`${e.arm} ${e.case}`, e.digest]));
	const out: string[] = [];
	const same = (a: string, b: string) => {
		const [x, y] = [by.get(a), by.get(b)];
		if (x !== undefined && y !== undefined && x !== y) out.push(`${a} is not ${b}`);
	};
	for (const c of cases) {
		// One alone has no neighbor to see, and with no Soldier there is no order to hear.
		if (c.total - c.leaders === 1 && !c.leaders) same(`candidate ${c.id}`, `socialMuted ${c.id}`);
		if (!c.leaders) {
			same(`candidate ${c.id}`, `orderMuted ${c.id}`);
			same(`socialMuted ${c.id}`, `bothMuted ${c.id}`);
		}
		// `relay`'s own muted run is the muted arm's run of the same cue.
		if (c.kind === 'relay' && c.variant === 'linked')
			same(`socialMuted ${c.id}`, `candidate ${c.id.replace('/linked/', '/muted/')}`);
	}
	return out;
}

/**
 * Whether the scorecard can tell a sound answer from a broken one, on development towns,
 * before it is locked: why not, or nothing. `ceiling` is the best card anybody has really
 * played there. A perfect 1 on paper is no headroom.
 */
export function headroomFaults(
	baseline: Card,
	ceiling: Card,
	broken: Readonly<Record<string, Card>>
): string[] {
	const out: string[] = [];
	const cards = { baseline, ceiling, ...broken };
	for (const [name, c] of Object.entries(cards))
		if (c.composite === null) out.push(`${name}: its runs are not whole`);
	if (!Object.keys(broken).length) out.push('no broken control was played');
	if (ceiling.hard.length) out.push(`ceiling: ${ceiling.hard[0]}`);
	if (out.length) return out;
	const left = ceiling.composite! - baseline.composite!;
	if (left < BARS.headroom) out.push(`${left.toFixed(3)} left to gain, not ${BARS.headroom}`);
	for (const a of AXES) {
		const top = ceiling.axes[a];
		if (top === undefined) {
			out.push(`${a}: not played`);
			continue;
		}
		for (const [name, c] of Object.entries(broken)) {
			const by = top - (c.axes[a] ?? 0);
			if (by < BARS.separation) out.push(`${a}: ${name} is only ${by.toFixed(3)} under the best`);
		}
	}
	return out;
}
