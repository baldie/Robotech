/**
 * The search for a Scout's six weights (#3506): a small seeded evolution, offline,
 * over whatever `Evaluator` it is handed. One vector is a whole population's: every
 * Scout in an encounter has the same one. ./optimize.md has the contract and the
 * commands, ./protocol.md how a vector is scored, ./optimize.checkpoint what is kept.
 *
 * It sees development towns alone. A generation's vectors all play the same cases,
 * beside what ships and the hand-made reference. The next generation plays other
 * towns, so scores compare within a generation only, and the best are played again.
 */
import { drawFrom } from '../../../src/core/breach/random';
import { RANGES, TERMS, type InstinctTable } from '../../../src/core/earth/instincts';
import {
	begun,
	casesFor,
	compatible,
	identityOf,
	keyOf,
	load,
	loadRaw,
	outsideGit,
	REFERENCE_VECTOR,
	save,
	saveRaw,
	SEARCH_SCHEMA,
	SEARCH_VERSION,
	tableOf,
	type Candidate,
	type Config,
	type Current,
	type Scored,
	type State,
	type Vector,
	type Why
} from './optimize.checkpoint';
import { BUDGET, FITNESS, protocolHash, siteOf, type Case } from './protocol';
import { fitness, rank, type Ranked } from './protocol.judge';
import type { Encounter } from './protocol.reduce';

// ---- The evaluator ----

/** Cases to play as one arm. */
export interface Job {
	readonly id: string;
	readonly arm: 'shipped' | 'B';
	/** The weights every Scout has, and the name each `Encounter.weights` must give; null for what ships. */
	readonly table: InstinctTable | null;
	readonly weights: string | null;
	/** Development cases of one town. */
	readonly cases: readonly Case[];
}

export interface Evaluator {
	/** Its name and version. Another one cannot go on with this one's search. */
	readonly id: string;
	/** The sites (`siteOf`) among `cases` whose town lacks the ground, by the town alone. */
	ineligible(cases: readonly Case[], signal: AbortSignal): Promise<Iterable<string>>;
	/**
	 * One encounter for each case, by the job alone: the same job gives the same ones,
	 * in any order and beside any other. Throws if it cannot. `signal` says that time is up.
	 */
	play(job: Job, signal: AbortSignal): Promise<readonly Encounter[]>;
}

// ---- The plan ----

/** The first search as #3499 froze it: its ceilings. */
export const PLAN: Config = {
	...{ seed: 3506, elites: 2, parents: 3, step: 0.35, cool: 0.8 },
	...{ generations: BUDGET.generations, vectors: BUDGET.vectors },
	...{ towns: FITNESS.townsPerGeneration, encounters: BUDGET.encounters },
	...{ wallMs: BUDGET.wallMs, workers: BUDGET.workers }
};
/** Small enough to see that it all works, and to time an evaluator by. */
export const SMOKE: Config = {
	...{ ...PLAN, generations: 2, vectors: 4, elites: 1, parents: 2 },
	...{ towns: 1, encounters: 240, wallMs: 600_000 }
};

type Limits = Pick<Config, 'generations' | 'vectors' | 'encounters' | 'wallMs' | 'workers'>;

/** Throws if `c` is no search, or is past `limits`. */
export function checkConfig(c: Config, limits: Limits = BUDGET): void {
	const wrong: string[] = [];
	const whole = (k: keyof Config, least: number, most: number) => {
		if (!Number.isSafeInteger(c[k]) || c[k] < least || c[k] > most)
			wrong.push(`${k} is ${c[k]}, not a whole number from ${least} to ${most}`);
	};
	whole('seed', 0, 2 ** 32 - 1);
	whole('generations', 1, limits.generations);
	whole('vectors', 2, limits.vectors);
	whole('elites', 0, c.vectors - 2);
	whole('parents', 1, c.vectors);
	whole('towns', 1, FITNESS.townsPerGeneration);
	whole('encounters', 1, limits.encounters);
	whole('wallMs', 1, limits.wallMs);
	whole('workers', 1, limits.workers);
	for (const k of ['step', 'cool'] as const)
		if (!(c[k] > 0 && c[k] <= 1)) wrong.push(`${k} is ${c[k]}, not over 0 and up to 1`);
	if (wrong.length) throw new Error(wrong.join('; '));
}

// ---- Making vectors ----

/** Weights are whole ten-thousandths: short to write down, and the same is the same. */
const GRAIN = 1e4;
const grained = (n: number) => Math.round(n * GRAIN) / GRAIN;

/** A number from the random stream, whose place is kept so that a search can go on from it. */
class Stream {
	constructor(public state: number) {}
	next(): number {
		const { value, next } = drawFrom(this.state);
		this.state = next;
		return value;
	}
}

const anywhere = (rnd: Stream): Vector =>
	TERMS.map((t) => grained(RANGES[t].least + rnd.next() * (RANGES[t].most - RANGES[t].least)));

/** `v` with about half its weights moved, at least one, each by up to `step` of its range, mostly less. */
export function mutate(v: Vector, step: number, rnd: Stream): Vector {
	const sure = Math.floor(rnd.next() * TERMS.length);
	return TERMS.map((t, k) => {
		// All are drawn whether or not they are used, so that each takes its turn in the stream.
		const [on, a, b] = [rnd.next() < 0.5, rnd.next(), rnd.next()];
		if (!on && k !== sure) return v[k]!;
		const { least, most } = RANGES[t];
		const to = v[k]! + (a + b - 1) * step * (most - least);
		// Past an end it turns back, and does not pile up there.
		const back = to < least ? 2 * least - to : to > most ? 2 * most - to : to;
		return grained(Math.min(most, Math.max(least, back)));
	});
}

const TRIES = 200;

/** Generation `g`'s vectors: the reference, the last one's best, and new ones never tried before. */
export function populate(config: Config, history: State['history'], rng: number) {
	const g = history.length;
	const rnd = new Stream(rng);
	const tried = new Set(history.flatMap((h) => h.ranked.map((c) => c.key)));
	const reference: Candidate = {
		...{ key: keyOf(REFERENCE_VECTOR), vector: REFERENCE_VECTOR },
		lineage: { how: 'reference', born: 0, from: null }
	};
	const last = (history.at(-1)?.ranked ?? []).filter((c) => c.fitness.score !== null);
	const kept = last
		.filter((c) => c.key !== reference.key)
		.slice(0, config.elites)
		.map(({ key, vector, lineage }): Candidate => ({ key, vector, lineage }));
	const population = [reference, ...kept];
	for (const c of population) tried.add(c.key);

	const parents = last.length ? last.slice(0, config.parents) : [reference];
	const step = config.step * config.cool ** g;
	let duplicates = 0;
	for (let tries = 0; population.length < config.vectors && tries < TRIES; tries++) {
		// The first generation looks both round the reference and everywhere else.
		const random = g === 0 && population.length % 2 === 0;
		const from = parents[Math.floor(rnd.next() * parents.length)]!;
		const vector = random ? anywhere(rnd) : mutate(from.vector, step, rnd);
		const key = keyOf(vector);
		if (tried.has(key)) {
			duplicates++;
			continue;
		}
		tried.add(key);
		tableOf(vector);
		const lineage = random
			? ({ how: 'random', born: g, from: null } as const)
			: ({ how: 'mutation', born: g, from: from.key } as const);
		population.push({ key, vector, lineage });
	}
	return { population, duplicates, rng: rnd.state };
}

// ---- Playing and scoring one generation ----

const byId = (cases: readonly Case[]) => new Map(cases.map((c) => [c.id, c]));

/** What a generation plays: what ships first, then each vector, a town at a time. */
export function jobsOf({ cases, ineligible, population }: Current, config: Config, g: number) {
	const all = byId(casesFor(config, g));
	const own = cases.map((id) => all.get(id)!).filter((c) => !ineligible.includes(siteOf(c)));
	const towns = [...new Set(own.map((c) => c.town))];
	const arms = [null, ...population];
	return arms.flatMap((v) =>
		towns.map((town): Job => ({
			id: `${v?.key ?? 'shipped'}/${town}`,
			arm: v ? 'B' : 'shipped',
			table: v && tableOf(v.vector),
			weights: v?.key ?? null,
			cases: own.filter((c) => c.town === town)
		}))
	);
}

/** What keeps `list` from being all of `job` and nothing else. A run with a fault in it is whole: `fitness` refuses that. */
export function incomplete(job: Job, list: readonly Encounter[]): string[] {
	const wanted = byId(job.cases);
	const out: string[] = [];
	for (const e of list) {
		const c = wanted.get(e.case);
		if (!wanted.delete(e.case)) out.push(`${e.case} was not asked for, or came twice`);
		if (e.arm !== job.arm) out.push(`${e.case} was played as ${e.arm}`);
		if (e.weights !== job.weights) out.push(`${e.case} had other weights`);
		if (e.protocol !== protocolHash()) out.push(`${e.case} was played by another protocol`);
		if (c && e.rng !== c.rng) out.push(`${e.case} had another random stream`);
		if (e.end === 'timeout') out.push(`${e.case} timed out`);
	}
	return [...out, ...[...wanted.keys()].map((id) => `${id} is missing`)];
}

/** How far `v` is from the hand-made reference, squared, each weight by its range. */
const fromReference = (v: Vector) =>
	TERMS.reduce((sum, t, k) => {
		const d = (v[k]! - REFERENCE_VECTOR[k]!) / (RANGES[t].most - RANGES[t].least);
		return sum + d * d;
	}, 0);

function score(dir: string, current: Current, config: Config): readonly Scored[] {
	const { generation: g, population, done } = current;
	const cases = casesFor(config, g);
	const of = (arm: string) =>
		done.filter((d) => d.job.startsWith(`${arm}/`)).flatMap((d) => loadRaw(dir, g, d));
	const shipped = of('shipped');
	const out = new Set(current.ineligible);
	const ranked = (c: Scored): Ranked => ({ ...c, fromReference: fromReference(c.vector) });
	return population
		.map((c): Scored => ({ ...c, fitness: fitness(cases, of(c.key), shipped, out) }))
		.sort((a, b) => rank(ranked(a), ranked(b)));
}

// ---- The search ----

export interface Options {
	/** Where its files go: git-ignored, and one search's alone. */
	readonly dir: string;
	readonly evaluator: Evaluator;
	readonly made: { readonly revision: string; readonly code: string };
	/** Aborted, no job is begun, those going are finished and kept, and it stops. */
	readonly cancel?: AbortSignal;
	/** ms, for the budget and the estimate alone: no choice is made by it but when to stop. */
	readonly now?: () => number;
	readonly log?: (line: string) => void;
	readonly limits?: Limits;
}

/** A new search in `dir`. */
export async function search(config: Config, o: Options): Promise<State> {
	checkConfig(config, o.limits);
	outsideGit(o.dir);
	if (begun(o.dir)) throw new Error(`There is a search in ${o.dir}: resume it, or name another`);
	const state: State = {
		...{ schema: SEARCH_SCHEMA, version: SEARCH_VERSION, revision: o.made.revision },
		identity: identityOf(config, o.evaluator.id, o.made.code),
		...{ config, rng: config.seed, history: [], current: null, stop: null },
		spent: { encounters: 0, played: 0, playedMs: 0, longestMs: 0, ms: 0 }
	};
	save(o.dir, state);
	return advance(state, o);
}

/** Goes on with the search in `dir`, from the last job it finished. One at its end stays as it is. */
export async function resume(o: Options): Promise<State> {
	const state = load(o.dir);
	checkConfig(state.config, o.limits);
	outsideGit(o.dir);
	compatible(state, identityOf(state.config, o.evaluator.id, o.made.code));
	const over: readonly (Why | undefined)[] = ['generations', 'encounters', 'wall'];
	if (over.includes(state.stop?.why)) return state;
	return advance({ ...state, stop: null }, o);
}

/** Why a search stops, thrown to its one way out. */
class Stop extends Error {
	constructor(
		readonly why: Why,
		what: string
	) {
		super(what);
	}
}
const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function advance(state: State, o: Options): Promise<State> {
	const { dir, evaluator, cancel, now = () => performance.now(), log = () => {} } = o;
	const { config } = state;
	const began = now();
	const before = state.spent.ms;
	const gone = () => before + now() - began;
	let s = state;
	const keep = (more: Partial<State>) => {
		s = { ...s, ...more };
		s = { ...s, spent: { ...s.spent, ms: gone() } };
		save(dir, s);
	};

	const late = new AbortController();
	const timer = setTimeout(() => late.abort(), Math.max(0, config.wallMs - before));
	const wall = () => new Stop('wall', `${config.wallMs} ms are up`);
	/** What `ask` gives, or a Stop: once time is up it is not waited for. */
	const inTime = async <T>(ask: () => Promise<T>): Promise<T> => {
		if (late.signal.aborted) throw wall();
		let up = () => {};
		const never = new Promise<never>((_, reject) => {
			up = () => reject(wall());
			late.signal.addEventListener('abort', up, { once: true });
		});
		try {
			return await Promise.race([ask(), never]);
		} catch (e) {
			throw e instanceof Stop ? e : new Stop('failed', messageOf(e));
		} finally {
			late.signal.removeEventListener('abort', up);
		}
	};

	const open = async (): Promise<void> => {
		const g = s.history.length;
		const cases = casesFor(config, g);
		if (cases.some((c) => c.split !== 'development')) throw new Error('Not a development case');
		const sites = new Set(cases.map(siteOf));
		const ineligible = [...new Set(await inTime(() => evaluator.ineligible(cases, late.signal)))];
		const unknown = ineligible.find((site) => !sites.has(site));
		if (unknown !== undefined) throw new Stop('failed', `${unknown} is no site of these cases`);
		const { population, duplicates, rng } = populate(config, s.history, s.rng);
		const current: Current = {
			...{ generation: g, cases: cases.map((c) => c.id), ineligible: ineligible.sort() },
			...{ duplicates, rng, population, done: [] }
		};
		const wants = jobsOf(current, config, g).reduce((n, j) => n + j.cases.length, 0);
		// One begun and not finished would tell nothing.
		if (s.spent.encounters + wants > config.encounters)
			throw new Stop(
				'encounters',
				`generation ${g} wants ${wants}, and ${config.encounters - s.spent.encounters} are left`
			);
		keep({ current, rng });
	};

	const playOne = async (job: Job, g: number): Promise<void> => {
		const n = job.cases.length;
		if (s.spent.encounters + n > config.encounters)
			throw new Stop('encounters', `no ${n} left for ${job.id}`);
		if (gone() + s.spent.longestMs >= config.wallMs) throw wall();
		// Counted before it is played, so that one that fails or is killed is not free.
		keep({ spent: { ...s.spent, encounters: s.spent.encounters + n } });
		const from = now();
		const list = await inTime(() => evaluator.play(job, late.signal));
		const wrong = incomplete(job, list);
		if (wrong.length) throw new Stop('failed', `${job.id}: ${wrong.join('; ')}`);
		const took = now() - from;
		const done = {
			job: job.id,
			cases: list.map((e) => e.case),
			raw: saveRaw(dir, g, job.id, list)
		};
		const { played, playedMs, longestMs } = s.spent;
		keep({
			current: { ...s.current!, done: [...s.current!.done, done] },
			spent: {
				...{ ...s.spent, played: played + n, playedMs: playedMs + took },
				longestMs: Math.max(longestMs, took)
			}
		});
	};

	/** All jobs left of this generation, `workers` at once. The first Stop is thrown when the last of them is in. */
	const play = async (current: Current): Promise<void> => {
		const over = new Set(current.done.map((d) => d.job));
		const g = current.generation;
		const left = jobsOf(current, config, g).filter((j) => !over.has(j.id));
		let stop: unknown = null;
		const worker = async () => {
			while (!stop && left.length) {
				try {
					// Lets a signal in, however busy the evaluator keeps this thread.
					await new Promise((go) => setImmediate(go));
					if (cancel?.aborted) throw new Stop('cancelled', 'as asked');
					const job = left.shift();
					if (job) await playOne(job, g);
				} catch (e) {
					stop ??= e;
				}
			}
		};
		await Promise.all(Array.from({ length: config.workers }, worker));
		if (stop) throw stop;
	};

	try {
		while (s.history.length < config.generations) {
			if (cancel?.aborted) throw new Stop('cancelled', 'as asked');
			if (!s.current) await open();
			await play(s.current!);
			const { generation, cases, ineligible, duplicates, rng } = s.current!;
			const ranked = score(dir, s.current!, config);
			const [best] = ranked;
			if (best!.fitness.score === null)
				throw new Stop(
					'failed',
					`no vector of generation ${generation} has a score: ${best!.fitness.why.slice(0, 3).join('; ')}`
				);
			const over = { generation, cases, ineligible, duplicates, rng, ranked };
			keep({ history: [...s.history, over], current: null });
			log(
				`generation ${generation}: ${best!.key} (${best!.lineage.how}) ${best!.fitness.score}, reference ${scoreOfReference(ranked)}`
			);
		}
		keep({ stop: { why: 'generations', what: `all ${config.generations} played` } });
	} catch (e) {
		if (!(e instanceof Stop)) throw e;
		keep({ stop: { why: e.why, what: e.message } });
		log(`stopped (${e.why}): ${e.message}`);
	} finally {
		clearTimeout(timer);
	}
	return s;
}

const scoreOfReference = (ranked: readonly Scored[]) =>
	ranked.find((c) => c.lineage.how === 'reference')!.fitness.score;

// ---- What comes of it ----

/** The vectors validation may be shown: the last whole generation's best, those better than the reference alone. */
export function finalists({ history }: State): readonly Scored[] {
	const ranked = history.at(-1)?.ranked ?? [];
	const reference = ranked.findIndex((c) => c.lineage.how === 'reference');
	return ranked
		.slice(0, Math.max(0, reference))
		.filter((c) => c.fitness.score !== null)
		.slice(0, BUDGET.validated);
}

/** How long `plan` would take at the rate `state` measured, one job at a time, and how much of it its budget lets through. */
export function estimate({ spent, config }: State, plan: Config = PLAN) {
	if (!spent.played) throw new Error('Nothing was played, so nothing was measured');
	const msEach = spent.playedMs / spent.played;
	const each = (plan.vectors + 1) * casesFor(plan, 0).length;
	const affordable = Math.min(plan.generations, Math.floor(plan.encounters / each));
	const msGeneration = each * msEach;
	const inWall = Math.min(affordable, Math.floor(plan.wallMs / msGeneration));
	return { msEach, measuredWorkers: config.workers, each, affordable, msGeneration, inWall };
}
