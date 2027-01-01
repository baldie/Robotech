/**
 * What the pilot's runs show, and whether that is enough to lock the second study (#4067,
 * ./pilot.md). Pure: rows and figures in, gates out. A gate that is not passed keeps every
 * protected town shut, and each says by how much it was missed.
 */
import { estimate as overTowns } from '../protocol.judge';
import { estimate, LEAST, type Pace, type Plan } from './budget';
import { END_NAMES, endOf, PARAMS, type Param } from './pilot.vectors';
import { cardOf, headroomFaults, type Card, type Stagings } from './scorecard.judge';
import { playedBy, SHUT, type Manifest, type Shut } from './scorecard.manifest';
import {
	AXES,
	BARS,
	casesOf,
	cellOf,
	planOf,
	TOWNS,
	type Arm,
	type Case,
	type KindName
} from './scorecard.plan';
import type { Guard } from './scorecard.reduce';
import type { ChainReport } from './trial.cause';
import type { Acts } from './trial.tell';
import type { Row } from './trial.report';

/** A vector's rows by case. */
export type Rows = ReadonlyMap<string, Row>;
const mean = (list: readonly number[]) =>
	list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;
export const round = (n: number) => Math.round(n * 1000) / 1000;

export interface Gate {
	readonly name: string;
	readonly ok: boolean;
	/** Why not; empty if it is passed. */
	readonly why: readonly string[];
}
const gate = (name: string, why: readonly string[]): Gate => ({ name, ok: !why.length, why });

// ---- Do the weights matter ----

export interface Effect {
	readonly vector: string;
	/** Choices about something noticed that had more than one answer; what was chosen; ticks each had their bodies. */
	readonly open: number;
	readonly chose: Acts['chose'];
	readonly ran: Acts['ran'];
	/** ...and ticks that something older had their bodies instead. */
	readonly held: number;
	/** Choices that those in view changed. */
	readonly bySight: number;
	readonly composite: number | null;
	readonly axes: Card['axes'];
	/** Kinds with a case in which, beside the reference, they chose or did another thing about what they noticed; went elsewhere; and scored otherwise. */
	readonly acted: readonly KindName[];
	readonly moved: readonly KindName[];
	readonly scored: readonly KindName[];
}
const added = <K extends string>(all: readonly Readonly<Partial<Record<K, number>>>[]) => {
	const out: Partial<Record<K, number>> = {};
	for (const one of all)
		for (const [k, n] of Object.entries(one) as [K, number][]) out[k] = (out[k] ?? 0) + n;
	return out;
};
const sorted = (o: object) =>
	JSON.stringify(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));

/** `rows`, `vector`'s, beside the hand-set one's on the same cases. */
export function effectOf(
	vector: string,
	cases: readonly Case[],
	rows: Rows,
	reference: Rows,
	cards: { readonly own: Card; readonly reference: Card }
): Effect {
	const kinds = (differs: (a: Row, b: Row) => boolean) => [
		...new Set(
			cases.flatMap((c) => {
				const [a, b] = [rows.get(c.id), reference.get(c.id)];
				return a && b && differs(a, b) ? [c.kind] : [];
			})
		)
	];
	const own = [...rows.values()].map((r) => r.provenance);
	const cells = (card: Card) =>
		new Map(
			card.cells.map((c) => [
				`${c.town}/${c.kind}/${c.total}`,
				{ kind: c.kind, score: c.scored?.score ?? JSON.stringify(c.guard) }
			])
		);
	const was = cells(cards.reference);
	return {
		vector,
		open: own.reduce((n, p) => n + p.acts.open, 0),
		chose: added(own.map((p) => p.acts.chose)),
		ran: added(own.map((p) => p.acts.ran)),
		held: own.reduce((n, p) => n + p.acts.held, 0),
		bySight: own.reduce((n, p) => n + p.bySight, 0),
		composite: cards.own.composite,
		axes: cards.own.axes,
		acted: kinds(
			(a, b) =>
				a.provenance.acts.settled.join() !== b.provenance.acts.settled.join() ||
				sorted(a.provenance.acts.ran) !== sorted(b.provenance.acts.ran)
		),
		moved: kinds((a, b) => a.encounter.digest !== b.encounter.digest),
		scored: [
			...new Set(
				[...cells(cards.own)].flatMap(([k, c]) => (was.get(k)?.score === c.score ? [] : [c.kind]))
			)
		]
	};
}

/** Weights that moved nobody, in any case, from either end of their range: a search has nothing to learn of them. */
export const inertIn = (effects: ReadonlyMap<string, Effect>): readonly Param[] =>
	PARAMS.filter((p) => END_NAMES.every((e) => effects.get(endOf(p, e))?.moved.length === 0));

/** Two vectors and two families, each acting otherwise and coming to something else by it. */
const REACHES = { vectors: 2, kinds: 2 } as const;
export function sensitivityGate(
	effects: ReadonlyMap<string, Effect>,
	extremes: readonly string[],
	searched: readonly Param[]
): Gate {
	const far = extremes.filter((name) => {
		const e = effects.get(name);
		return e && e.acted.filter((k) => e.scored.includes(k)).length >= REACHES.kinds;
	});
	const missing = PARAMS.flatMap((p) => END_NAMES.map((e) => endOf(p, e))).filter(
		(n) => !effects.has(n)
	);
	const dead = inertIn(effects).filter((p) => searched.includes(p));
	return gate('sensitivity', [
		...(missing.length ? [`${missing.length} ends not played, ${missing[0]} first`] : []),
		...(far.length < REACHES.vectors
			? [`${far.length} extreme vectors act and score otherwise in ${REACHES.kinds} families`]
			: []),
		...dead.map((p) => `${p} is searched and moves nobody`)
	]);
}

// ---- Is there room, and is it sound ----

/** The best real card by its composite, and why the scorecard could not be locked by it. */
export function headroomGate(
	directed: Card,
	played: ReadonlyMap<string, Card>,
	broken: Readonly<Record<string, Card>>
): Gate & { readonly best: string | null } {
	const whole = [...played].filter(([, c]) => c.composite !== null && !c.hard.length);
	const [best] = whole.sort(([, a], [, b]) => b.composite! - a.composite!);
	if (!best) return { ...gate('headroom', ['no vector was played whole']), best: null };
	return { ...gate('headroom', headroomFaults(directed, best[1], broken)), best: best[0] };
}
/**
 * Whether anything real is better than the hand: `learning` (./scorecard.plan `CONTRASTS`) is judged
 * against that, and a search cannot be credited with what nobody could gain. ../colony-v2.md
 * has the room against Directed alone; this is #4067's own.
 */
export function learningGate(hand: string, played: ReadonlyMap<string, Card>): Gate {
	const by = played.get(hand)?.composite ?? null;
	const others = [...played].flatMap(([v, c]) =>
		v === hand || c.composite === null || c.hard.length ? [] : [[v, c.composite] as const]
	);
	const [best] = others.sort((a, b) => b[1] - a[1]);
	if (by === null || !best) return gate('learning', ['nothing whole to hold the hand-set one to']);
	const left = best[1] - by;
	return gate(
		'learning',
		left >= BARS.gain
			? []
			: [`${best[0]} is ${left.toFixed(3)} over the hand-set one, not ${BARS.gain}`]
	);
}
/** The most any one vector came to on each axis. */
export const topsOf = (played: ReadonlyMap<string, Card>) =>
	Object.fromEntries(
		AXES.map((a) => [a, round(Math.max(0, ...[...played.values()].map((c) => c.axes[a] ?? 0)))])
	);

/**
 * Every run of each stage there, begun alike in every arm, and none of them doing what none may.
 * Enough made twice is asked of a stage and not of each vector: 36 runs of one vector, one in 16
 * picked by name, may have none, and no verdict rests on them. ./scorecard.judge asks it of each
 * arm it judges.
 */
export function pairsGate(stages: Readonly<Record<string, ReadonlyMap<string, Card>>>): Gate {
	const why: string[] = [];
	for (const [stage, cards] of Object.entries(stages)) {
		const begun = new Map<string, string>();
		let [runs, twice] = [0, 0];
		for (const [name, card] of cards) {
			for (const what of ['missing', 'broken', 'hard'] as const)
				if (card[what].length)
					why.push(`${stage} ${name}: ${card[what].length} ${what}, ${card[what][0]}`);
			runs += card.planned;
			twice += card.planned * card.audited;
			for (const c of card.cells) {
				const key = `${c.town}/${c.kind}/${c.total}`;
				if ((begun.get(key) ?? c.before) !== c.before)
					why.push(`${stage} ${name}: ${key} began otherwise`);
				begun.set(key, c.before);
			}
		}
		if (twice < runs * BARS.audited || !runs) why.push(`${stage}: too few runs made twice`);
	}
	return gate('pairs', why);
}

/** The same jobs played four ways: on kept towns, fresh ones, and stopped half way and gone on with. */
export function restoreGate(ways: Readonly<Record<string, readonly string[]>>): Gate {
	const [[first, base = []] = ['nothing'], ...rest] = Object.entries(ways);
	return gate('restore', [
		...(base.length && rest.length ? [] : ['nothing was played again']),
		...rest.flatMap(([name, got]) => {
			const k = base.findIndex((d, n) => d !== got[n]);
			if (got.length !== base.length) return [`${name}: ${got.length} runs, not ${base.length}`];
			return k < 0 ? [] : [`${name} is not ${first}, from run ${k}`];
		})
	]);
}

// ---- Can the verdict be given ----

export interface Spread {
	/** Of the towns' differences, their standard deviation. */
	readonly sd: number;
	readonly band: number;
	/** Half the 95% range that so many towns would have, by it. */
	readonly half: Readonly<Record<'validation' | 'final', number>>;
	/** Towns it would take to fit in the band were there no difference at all. */
	readonly towns: number;
}
/** How far apart the towns are on each guardrail, `b` less `a`. */
export function spreadOf(a: Card, b: Card): Readonly<Record<keyof Guard, Spread>> {
	const townsOf = (card: Card, g: keyof Guard) => {
		const by = new Map<string, Map<string, number[]>>();
		for (const c of card.cells) {
			if (!c.guard) continue;
			const kinds = by.get(c.town) ?? new Map<string, number[]>();
			kinds.set(c.kind, [...(kinds.get(c.kind) ?? []), c.guard[g]]);
			by.set(c.town, kinds);
		}
		return new Map([...by].map(([t, k]) => [t, mean([...k.values()].map(mean))]));
	};
	/** Half the 95% range of `n` towns that are 1 apart. */
	const half = (n: number) => {
		const unit = Array.from({ length: n }, (_, k) => (k % 2 ? 1 : -1));
		const sd = Math.sqrt(unit.reduce((s, d) => s + (d - mean(unit)) ** 2, 0) / (n - 1));
		const { low, high } = overTowns(unit);
		return (high - low) / 2 / sd;
	};
	return Object.fromEntries(
		(Object.keys(BARS.guard) as (keyof Guard)[]).map((g) => {
			const [was, now] = [townsOf(a, g), townsOf(b, g)];
			const d = [...now].map(([t, n]) => n - was.get(t)!);
			const m = mean(d);
			const sd =
				d.length > 1 ? Math.sqrt(d.reduce((s, n) => s + (n - m) ** 2, 0) / (d.length - 1)) : 0;
			const band = BARS.guard[g];
			let towns = 2;
			while (towns < 500 && sd * half(towns) > band) towns++;
			return [
				g,
				{
					...{ sd: round(sd), band, towns },
					half: {
						validation: round(sd * half(TOWNS.played.validation)),
						final: round(sd * half(TOWNS.played.final))
					}
				}
			];
		})
	) as Record<keyof Guard, Spread>;
}
/** `choices`: how often a Scout came to a choice of the colony's in all the cases with a player, whatever the vector. */
export const guardGate = (spread: Readonly<Record<string, Spread>>, choices: number): Gate =>
	gate('guardrails', [
		...(choices
			? []
			: [
					'no Scout came to one colony choice in any case with a player: they would pass any vector'
				]),
		...Object.entries(spread).flatMap(([g, s]) =>
			(['validation', 'final'] as const).flatMap((split) =>
				s.half[split] > s.band
					? [
							`${g}: ${TOWNS.played[split]} ${split} towns give ±${s.half[split]}, and the band is ±${s.band} (${s.towns} would do)`
						]
					: []
			)
		)
	]);

/** ms of the workers' time together that a run takes, by how many Invid are in it. */
export const paceOf = (runs: readonly { readonly total: number; readonly ms: number }[]) => {
	const by = new Map<number, number[]>();
	for (const { total, ms } of runs) by.set(total, [...(by.get(total) ?? []), ms]);
	return Object.fromEntries([...by].map(([n, list]) => [n, mean(list)]));
};
export interface Capacity {
	/** What was really timed: one whole generation. */
	readonly generation: { readonly runs: number; readonly seconds: number };
	readonly search: ReturnType<typeof estimate>;
	readonly stages: Readonly<Record<'validation' | 'final', number>>;
	readonly within: number;
}
/** The least search of ../colony-v2.md section 9, its vectors on every one of `fitCases`. */
export const SEARCH: Omit<Plan, 'perTown'> = { ...LEAST, controls: 1, spare: 0.15 };
/** Hours each stage takes, three whole arms in the validation towns and as good as five in the final ones (./scorecard.md): the search at the pace of the generation timed, the others by the sizes in them. */
export function capacityOf(
	generation: Capacity['generation'],
	perTown: number,
	/** Runs an hour at four workers, by size. */
	pace: Pace
): Capacity {
	const rate = (generation.runs / generation.seconds) * 3600;
	const hoursOf = (split: Shut, arms: number) =>
		casesOf(split, playedBy(split, [])).reduce((h, c) => {
			const of = pace[c.total];
			if (!of) throw new Error(`Nobody has measured ${c.total} Invid`);
			return h + arms / of;
		}, 0);
	const search = estimate({ ...SEARCH, perTown: { 5: perTown } }, { 5: rate });
	return {
		generation,
		search,
		stages: { validation: hoursOf('validation', 3), final: hoursOf('final', 5) },
		within: search.within
	};
}
export const capacityGate = ({ generation, search, stages, within }: Capacity): Gate =>
	gate('capacity', [
		...(generation.runs ? [] : ['no generation was timed']),
		...(search.fits ? [] : [`the search is ${round(search.short)} h too long`]),
		...search.under,
		...Object.entries(stages).flatMap(([s, h]) =>
			h > within ? [`${s} takes ${round(h)} h of ${within}`] : []
		)
	]);

// ---- The ground of the towns kept back ----

export interface GroundRead {
	readonly towns: readonly { readonly town: string; readonly layout: string }[];
	/** Layouts already looked at. */
	readonly earlier: readonly string[];
	readonly ineligible: Manifest['ineligible'];
}
export function groundGate({ towns, earlier, ineligible }: GroundRead): Gate {
	const old = new Set(earlier);
	const layouts = towns.map((t) => t.layout);
	const want = SHUT.reduce((n, s) => n + TOWNS.count[s], 0);
	return gate('ground', [
		...(towns.length === want ? [] : [`${towns.length} towns read, not ${want}`]),
		...towns.filter((t) => old.has(t.layout)).map((t) => `${t.town} is one already looked at`),
		...(new Set(layouts).size === layouts.length ? [] : ['one layout in two towns']),
		...SHUT.flatMap((s) => {
			const n = playedBy(s, ineligible).length;
			return n < TOWNS.played[s] ? [`${s}: ground in ${n} towns, not ${TOWNS.played[s]}`] : [];
		})
	]);
}

// ---- Word from Scout to Scout ----

export interface Chains {
	readonly chains: number;
	/** The second and the third of each: those moved by sight of the one before, in time, with nothing leaked. */
	readonly receivers: number;
	readonly bySight: number;
	readonly whole: number;
	readonly leaked: number;
	/** ...and those that took notice, and did not only walk another way. */
	readonly noticed: number;
	/** The most an axis that counted movement could come to. */
	readonly share: number;
}
export function chainsOf(all: readonly ChainReport[]): Chains {
	const links = all.flatMap((c) => c.links.map((l) => ({ ...l, leaked: c.leaked })));
	const last = (k: number) => k % 2 === 1;
	const moved = links.filter((l, k) => l.soon && !(last(k) && l.leaked)).length;
	return {
		...{ chains: all.length, receivers: links.length, bySight: moved },
		whole: all.filter((c) => c.whole).length,
		leaked: all.filter((c) => c.leaked).length,
		noticed: links.filter((l) => l.noticed).length,
		share: links.length ? round(moved / links.length) : 0
	};
}

/** `cases` as `arm` played them, from its rows. */
export const cardFrom = (arm: Arm, cases: readonly Case[], stagings: Stagings, rows: Rows): Card =>
	cardOf(
		arm,
		cases,
		stagings,
		[...rows.values()].map((r) => r.encounter)
	);

/** Whether each scored kind comes to more than one thing over `cards`, cell by cell: what a search could feel. */
export function flatKinds(cards: readonly Card[]): readonly KindName[] {
	const seen = new Map<string, Set<number>>();
	const kindAt = new Map<string, KindName>();
	for (const card of cards)
		for (const c of card.cells) {
			if (!c.scored || !planOf(c.kind).axis) continue;
			const key = cellOf({ town: c.town, kind: c.kind, total: c.total, leaders: 0 });
			kindAt.set(key, c.kind);
			seen.set(key, (seen.get(key) ?? new Set()).add(round(c.scored.score)));
		}
	const kinds = [...new Set(kindAt.values())];
	return kinds.filter((k) => [...seen].every(([key, s]) => kindAt.get(key) !== k || s.size === 1));
}
