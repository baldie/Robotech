/**
 * What the swarm's encounters come to (#3499, ./protocol.md): a fitness for the
 * search, on development towns, and a verdict on one comparison. Both compare
 * the same case in two arms, and neither gives a score while a case is missing.
 */
import {
	BARS,
	casesOf,
	CONTRASTS,
	FITNESS,
	NUMBERS,
	siteOf,
	townNames,
	type Arm,
	type Case,
	type ContrastName,
	type Split
} from './protocol';
import { reduce, type Encounter, type Measures } from './protocol.reduce';

const mean = (list: readonly number[]) => list.reduce((a, b) => a + b, 0) / list.length;
/** The mean of `f` over each group of `list` by `key`, each group counting the same. */
function meanBy<T>(list: readonly T[], key: (t: T) => string | number, f: (own: T[]) => number) {
	const groups = new Map<string | number, T[]>();
	for (const t of list) {
		const k = key(t);
		const own = groups.get(k);
		if (own) own.push(t);
		else groups.set(k, [t]);
	}
	return mean([...groups.values()].map(f));
}

/** A contact encounter's worth, 0 to 1. */
export function utility({ terms }: Measures): number {
	const w = FITNESS.weights;
	return w.soon * terms.soon + w.many * terms.many + w.productive * terms.productive;
}

/** Whether the player had, and took, the chance an `escape` or `decoy` case gives. */
const chance = (c: Case, m: Measures): number =>
	Number(c.role === 'decoy' ? m.drawn >= NUMBERS.drawn : m.escaped);

/** `list` by case, one arm's alone; and the faults of having two of one. */
function index(list: readonly Encounter[], arm: Arm) {
	const by = new Map<string, Encounter>();
	const faults: string[] = [];
	for (const e of list) {
		if (e.arm !== arm) continue;
		if (by.has(e.case)) faults.push(`${arm} ${e.case}: there are two of it`);
		by.set(e.case, e);
	}
	return { by, faults };
}

/** One case, or one of each size to match, in two arms. */
interface Pair {
	readonly c: Case;
	readonly was: Measures;
	readonly now: Measures;
}

/** What differs between a pair's two runs that must not. */
function unlike(was: Encounter, now: Encounter): string[] {
	const out: string[] = [];
	if (was.inputs !== now.inputs) out.push('other inputs');
	if (was.shared !== now.shared) out.push('other shared settings');
	if (was.rng !== now.rng) out.push('another random stream');
	if (was.weights !== null && now.weights !== null && was.weights !== now.weights)
		out.push('other weights');
	return out.map((what) => `${was.arm} and ${now.arm} ${now.case}: ${what}`);
}

// ---- Fitness ----

export interface Fitness {
	/** 0 to 1, or null: this vector has no score, and cannot be kept. */
	readonly score: number | null;
	readonly why: readonly string[];
	/** Its utility over the contact cases, and the shares of escapes and decoys it cost. */
	readonly utility: number;
	readonly lost: { readonly escape: number; readonly decoy: number };
	/** Its worst town's utility. */
	readonly worst: number;
	readonly encounters: number;
}

/** One vector's fitness as arm B, against what ships, over `cases` (./protocol `fitCases`). */
export function fitness(
	cases: readonly Case[],
	candidate: readonly Encounter[],
	shipped: readonly Encounter[],
	/** Sites whose town lacks the ground for them, found before any arm ran: `siteOf`. */
	ineligible: ReadonlySet<string> = new Set()
): Fitness {
	const why: string[] = [];
	const none = { utility: 0, lost: { escape: 0, decoy: 0 }, worst: 0, encounters: 0 };
	if (cases.some((c) => c.split !== 'development')) why.push('only development towns are for this');
	const now = index(candidate, 'B');
	const was = index(shipped, 'shipped');
	why.push(...now.faults, ...was.faults);
	const played = cases.filter((c) => !ineligible.has(siteOf(c)));
	if (1 - played.length / cases.length > BARS.ineligible) why.push('too many sites are ineligible');
	const vectors = new Set(candidate.map((e) => e.weights));
	if (vectors.size > 1) why.push('more than one vector');
	const pairs = played.flatMap((c): Pair[] => {
		const [a, b] = [was.by.get(c.id), now.by.get(c.id)];
		if (!a || !b) {
			why.push(`${c.id}: missing in ${a ? 'B' : 'shipped'}`);
			return [];
		}
		const [ra, rb] = [reduce(c, a), reduce(c, b)];
		why.push(...[...ra.faults, ...rb.faults].map((f) => `${c.id}: ${f}`), ...unlike(a, b));
		if (!ra.measures || !rb.measures) {
			why.push(`${c.id}: no result`);
			return [];
		}
		return [{ c, was: ra.measures, now: rb.measures }];
	});
	const scored = pairs.filter((p) => p.c.role === 'contact');
	if (!scored.length) why.push('nothing to score');
	if (why.length) return { score: null, why, ...none };

	// Every size counts the same, then every town: a big crowd's easy contacts buy no more than one Scout's.
	const worth = (list: readonly Pair[]) =>
		meanBy(
			list,
			(p) => p.c.total,
			(size) =>
				meanBy(
					size,
					(p) => p.c.town,
					(own) => mean(own.map((p) => utility(p.now)))
				)
		);
	const lose = (role: 'escape' | 'decoy') => {
		const own = pairs.filter((p) => p.c.role === role);
		return own.length
			? Math.max(0, mean(own.map((p) => chance(p.c, p.was) - chance(p.c, p.now))))
			: 0;
	};
	const lost = { escape: lose('escape'), decoy: lose('decoy') };
	const gained = worth(scored);
	const raw = gained - FITNESS.lossCost * (lost.escape + lost.decoy);
	const towns = [...new Set(scored.map((p) => p.c.town))];
	return {
		score: Math.round(Math.min(1, Math.max(0, raw)) / FITNESS.tie) * FITNESS.tie,
		why,
		utility: gained,
		lost,
		worst: Math.min(...towns.map((t) => worth(scored.filter((p) => p.c.town === t)))),
		encounters: pairs.length
	};
}

export interface Ranked {
	readonly fitness: Fitness;
	/** The vector, its fields in the schema's order, and how far it is from the hand-made reference. */
	readonly vector: readonly number[];
	readonly fromReference: number;
}
/**
 * The better first: score, then the better worst town, fewer chances lost, nearer
 * the reference, and last the smaller first number, so the order is always the
 * same. One with no score comes after all that have one.
 */
export function rank(a: Ranked, b: Ranked): number {
	const [fa, fb] = [a.fitness, b.fitness];
	if (fa.score === null || fb.score === null)
		return Number(fa.score === null) - Number(fb.score === null);
	const lost = (f: Fitness) => f.lost.escape + f.lost.decoy;
	const by = [
		fb.score - fa.score,
		fb.worst - fa.worst,
		lost(fa) - lost(fb),
		a.fromReference - b.fromReference,
		...a.vector.map((n, k) => n - (b.vector[k] ?? 0))
	];
	return by.find((d) => d !== 0) ?? 0;
}

// ---- Verdicts ----

/** Student's t, 97.5%, by degrees of freedom: the nearest at or under the ones there are. */
const T: readonly (readonly [number, number])[] = [
	...([
		[1, 12.71],
		[2, 4.303],
		[3, 3.182],
		[4, 2.776],
		[5, 2.571],
		[6, 2.447]
	] as const),
	...([
		[7, 2.365],
		[8, 2.306],
		[9, 2.262],
		[10, 2.228],
		[11, 2.201],
		[12, 2.179]
	] as const),
	...([
		[15, 2.131],
		[20, 2.086],
		[23, 2.069],
		[30, 2.042]
	] as const)
];

/** A mean over towns with its 95% range. One town is one sample, however much was played in it. */
export interface Estimate {
	readonly mean: number;
	readonly low: number;
	readonly high: number;
	readonly towns: number;
}
export function estimate(byTown: readonly number[]): Estimate {
	const n = byTown.length;
	if (n < 2) return { mean: n ? byTown[0]! : 0, low: -Infinity, high: Infinity, towns: n };
	const m = mean(byTown);
	const sd = Math.sqrt(byTown.reduce((s, d) => s + (d - m) ** 2, 0) / (n - 1));
	const t = T.filter(([df]) => df <= n - 1).at(-1)![1];
	const half = (t * sd) / Math.sqrt(n);
	return { mean: m, low: m - half, high: m + half, towns: n };
}

export type Outcome =
	/** A gain worth having is shown, and nothing that must be kept is lost. */
	| 'positive'
	/** A gain worth having is ruled out, or a loss is shown. */
	| 'negative'
	/** Neither is shown, or too little was played. */
	| 'inconclusive'
	/** A leak, an illegal act, a run that went another way, or pairs that do not match: no result at all. */
	| 'invalid';

export interface Verdict {
	readonly contrast: ContrastName;
	readonly split: Split;
	readonly outcome: Outcome;
	readonly why: readonly string[];
	/** Pairs the verdict rests on, of those planned in the towns begun; and the sites ruled out. */
	readonly pairs: number;
	readonly planned: number;
	readonly ineligible: number;
	/** Treatment less control. */
	readonly gain: Estimate;
	readonly bars: Readonly<Record<string, Estimate>>;
	/** The gain at each size, the sizes past the live cap among them: never judged. */
	readonly sizes: readonly {
		readonly total: number;
		readonly stress: boolean;
		readonly gain: Estimate;
	}[];
}

/** `contrast` on `split`'s towns, from all the `encounters` played there. */
export function judge(
	name: ContrastName,
	split: Split,
	encounters: readonly Encounter[],
	ineligible: ReadonlySet<string> = new Set()
): Verdict {
	const { control, treatment, totals, stress } = CONTRASTS[name];
	const invalid: string[] = [];
	const was = index(encounters, control.arm);
	const now = index(encounters, treatment.arm);
	invalid.push(...was.faults, ...now.faults);
	const all: readonly number[] = [...totals, ...stress];
	const casesAt = (leaders: 0 | 1) =>
		casesOf(
			split,
			townNames(split),
			all.map((total) => ({ total, leaders }))
		);
	const controls = casesAt(control.leaders);
	const pairsOf = casesAt(treatment.leaders).map((c, k) => ({ c, d: controls[k]! }));

	const pairs: Pair[] = [];
	const missing: string[] = [];
	const begun = new Set<string>();
	for (const { c, d } of pairsOf) {
		const [a, b] = [was.by.get(d.id), now.by.get(c.id)];
		if (!a && !b) continue;
		begun.add(c.town);
	}
	// Towns are played in order, so a bad one cannot be left out.
	const names = townNames(split);
	const reached = Math.max(-1, ...[...begun].map((t) => names.indexOf(t)));
	const wanted = new Set(names.slice(0, reached + 1));
	const judged = (c: Case) => (totals as readonly number[]).includes(c.total);
	let planned = 0;
	const out = new Set<string>();
	const sites = new Set<string>();
	for (const { c, d } of pairsOf) {
		if (!wanted.has(c.town)) continue;
		const [a, b] = [was.by.get(d.id), now.by.get(c.id)];
		if (judged(c)) sites.add(siteOf(c));
		if (ineligible.has(siteOf(c))) {
			out.add(siteOf(c));
			if (a || b) invalid.push(`${c.id}: played, and called ineligible`);
			continue;
		}
		if (judged(c)) planned++;
		const [ra, rb] = [a && reduce(d, a), b && reduce(c, b)];
		if (a) invalid.push(...ra!.faults.map((f) => `${control.arm} ${d.id}: ${f}`));
		if (b) invalid.push(...rb!.faults.map((f) => `${treatment.arm} ${c.id}: ${f}`));
		if (a && b) invalid.push(...unlike(a, b));
		if (ra?.measures && rb?.measures) pairs.push({ c, was: ra.measures, now: rb.measures });
		else if (judged(c)) missing.push(c.id);
	}

	/** `f` of each pair of `list`, treatment less control, by town: every size the same in each. */
	const over = (list: readonly Pair[], f: (m: Measures, c: Case) => number) =>
		estimate(
			names
				.map((t) => list.filter((p) => p.c.town === t))
				.filter((own) => own.length)
				.map((own) =>
					meanBy(
						own,
						(p) => p.c.total,
						(size) => mean(size.map((p) => f(p.now, p.c) - f(p.was, p.c)))
					)
				)
		);
	const main = pairs.filter((p) => judged(p.c));
	const role = (...roles: string[]) => main.filter((p) => roles.includes(p.c.role));
	const contact = role('contact');
	const gain = over(contact, utility);
	const bars = {
		soon: over(contact, (m) => m.terms.soon),
		many: over(contact, (m) => m.terms.many),
		productive: over(contact, (m) => m.terms.productive),
		escape: over(role('escape'), (m, c) => chance(c, m)),
		decoy: over(role('decoy'), (m, c) => chance(c, m)),
		// Turned round, so that for every bar less is worse.
		jammed: over(contact, (m) => -m.jammed),
		casualties: over(contact, (m) => -m.casualties / m.scouts)
	};
	const floor: Readonly<Record<keyof typeof bars, number>> = {
		...{ soon: -BARS.primary, many: -BARS.primary, productive: -BARS.primary },
		...{ escape: -BARS.chance, decoy: -BARS.chance },
		...{ jammed: -BARS.jammed, casualties: -BARS.casualties }
	};

	const short: string[] = [];
	if (missing.length) short.push(`${missing.length} planned cases missing, ${missing[0]} first`);
	if (sites.size && out.size / sites.size > BARS.ineligible)
		short.push(`${out.size} of ${sites.size} sites ineligible`);
	for (const [what, e] of Object.entries({ gain, escape: bars.escape, decoy: bars.decoy }))
		if (e.towns < BARS.towns) short.push(`${what}: ${e.towns} towns, not ${BARS.towns}`);
	for (const r of ['escape', 'decoy'] as const) {
		const own = role(r);
		const rate = own.length ? mean(own.map((p) => chance(p.c, p.was))) : 0;
		if (rate < BARS.chanceOffered)
			short.push(`${r}: the control gave the chance ${(100 * rate).toFixed(0)}% of the time`);
	}
	const keys = Object.keys(bars) as (keyof typeof bars)[];
	const worse = keys.filter((k) => bars[k].high < floor[k]).map((k) => `${k} is worse`);
	const unsure = keys
		.filter((k) => bars[k].low < floor[k])
		.map((k) => `${k} may be worse than its bar allows`);

	const decide = (): readonly [Outcome, readonly string[]] => {
		if (invalid.length) return ['invalid', invalid];
		if (short.length) return ['inconclusive', short];
		if (worse.length) return ['negative', worse];
		if (gain.high < BARS.practical) return ['negative', ['a gain worth having is ruled out']];
		if (gain.mean < BARS.practical || gain.low <= 0)
			return ['inconclusive', ['no gain worth having is shown']];
		return unsure.length ? ['inconclusive', unsure] : ['positive', []];
	};
	const [outcome, why] = decide();
	return {
		contrast: name,
		split,
		outcome,
		why,
		...{ pairs: main.length, planned, ineligible: out.size, gain, bars },
		sizes: all.map((total) => ({
			total,
			stress: !judged({ total } as Case),
			gain: over(
				pairs.filter((p) => p.c.total === total && p.c.role === 'contact'),
				utility
			)
		}))
	};
}

/**
 * What must be the same run in two arms, and is not: one Scout has no neighbors
 * to see (A is B), and with no Soldier there are no orders (B is C).
 */
export function parity(cases: readonly Case[], encounters: readonly Encounter[]): string[] {
	const [a, b, c] = (['A', 'B', 'C'] as const).map((arm) => index(encounters, arm).by);
	return cases.flatMap((k) => {
		const [ea, eb, ec] = [a!.get(k.id), b!.get(k.id), c!.get(k.id)];
		return [
			...(k.total === 1 && ea && eb && ea.digest !== eb.digest ? [`${k.id}: A is not B`] : []),
			...(k.leaders === 0 && eb && ec && eb.digest !== ec.digest ? [`${k.id}: B is not C`] : [])
		];
	});
}

/**
 * Whether the candidate may be proposed as a default, and only proposed: that is
 * David's to decide. All three must be shown on the final towns (or the reserve):
 * it beats what ships, with a Soldier there too, and it is the neighbors that do it.
 */
export const promotes = (overall: Verdict, neighbors: Verdict, directed: Verdict): boolean =>
	overall.contrast === 'overall' &&
	neighbors.contrast === 'neighbors' &&
	directed.contrast === 'directed' &&
	[overall, neighbors, directed].every(
		(v) => v.outcome === 'positive' && (v.split === 'final' || v.split === 'reserve')
	);
