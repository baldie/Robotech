/**
 * The colony's second search, played (#4068, ./README.md): two searches apart over the eleven
 * weights the pilot found alive, one generation of one of them from its checkpoint again, and a
 * runoff on towns neither has seen. Development towns alone: nothing here can open another.
 *
 *   npx tsx tools/colony-search/run.ts search --dir test-results/colony --lock <scorecard.locked.json>
 *   npx tsx tools/colony-search/run.ts report --dir test-results/colony --out test-results/colony/ledger.json
 *   npx tsx tools/colony-search/run.ts vector --dir test-results/colony --key <key>     # its tables, for trial.ts --weights
 *
 * `search` goes on from wherever it stopped, and its time is counted over all sittings.
 * `--smoke` plays a tiny one, whose scores decide nothing.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { codeNow, outsideGit, writeWhole } from '../invid/swarm/optimize.checkpoint';
import { BOUNDS, keptIn, runBatch } from '../invid/swarm/v2/batch';
import { fitCases, townNames, type Case } from '../invid/swarm/v2/scorecard.plan';
import { trialJob, type TrialJob, type TrialResult } from '../invid/swarm/v2/trial.job';
import { weightsHash } from '../invid/swarm/v2/trial.play';
import { heldLock, LOCK } from './lock';
import {
	barredBy,
	finalistOf,
	PLAN,
	pickOf,
	populate,
	rank,
	sha,
	SMOKE,
	townsOf,
	weightsFor,
	type Candidate,
	type Generation,
	type Plan,
	type Scored
} from './plan';
import { differences, opportunities, resultOf, rowsBy, staged, stagingsHash } from './score';

const FILE = fileURLToPath(import.meta.url);
const TOWNS = townNames('development');

// ---- What is kept ----

interface Runoff {
	readonly towns: readonly string[];
	readonly finalists: readonly Scored[];
	readonly barred: Readonly<Record<string, readonly string[]>>;
	/** The one that may be put forward; null for none. */
	readonly pick: string | null;
}
interface Replayed {
	readonly search: number;
	readonly generation: number;
	readonly same: boolean;
	readonly runs: number;
	readonly differ: readonly string[];
}
export interface State {
	readonly lock: string;
	readonly code: string;
	readonly revision: string;
	readonly node: string;
	readonly plan: Plan;
	readonly searches: readonly { readonly rng: number; readonly history: readonly Generation[] }[];
	/** One for each whole generation, in the order played: ms, and what the workers spent. */
	readonly clocks: readonly { readonly of: string; readonly ms: number; readonly runs: number }[];
	readonly sittings: number;
	readonly replay: Replayed | null;
	readonly runoff: Runoff | null;
	readonly stop: string | null;
}
const fileIn = (dir: string) => join(dir, 'search.json');
export function load(dir: string): State | null {
	if (!existsSync(fileIn(dir))) return null;
	const { checksum, state } = JSON.parse(readFileSync(fileIn(dir), 'utf8'));
	if (checksum !== sha(JSON.stringify(state))) throw new Error(`${fileIn(dir)} is damaged`);
	return state as State;
}
function save(dir: string, state: State) {
	const body = JSON.stringify(state);
	writeWhole(fileIn(dir), `{"checksum":"${sha(body)}","state":${body}}\n`);
}

/** The time gone, all sittings together: written down every few seconds, so a sitting that is killed is not free. */
export class Spent {
	private readonly from = performance.now();
	private readonly before: number;
	private readonly timer: NodeJS.Timeout;
	constructor(private readonly file: string) {
		this.before = existsSync(file) ? Number(JSON.parse(readFileSync(file, 'utf8')).ms) : 0;
		if (!(Number.isFinite(this.before) && this.before >= 0))
			throw new Error(`${file}: no time spent in it`);
		this.timer = setInterval(() => this.write(), 2000);
		this.timer.unref();
	}
	get ms() {
		return this.before + performance.now() - this.from;
	}
	write() {
		writeWhole(this.file, `${JSON.stringify({ ms: Math.round(this.ms) })}\n`);
	}
	stop() {
		clearInterval(this.timer);
		this.write();
	}
}

// ---- Playing ----

/** Directed, then each of `vectors`, on all of `cases`. */
const jobsFor = (vectors: readonly Candidate[], cases: readonly Case[]): TrialJob[] => [
	...cases.map((c) => trialJob(c, 'directed', 'directed')),
	...vectors.flatMap((v) => cases.map((c) => trialJob(c, 'candidate', v.key, weightsFor(v.vector))))
];

class Stop extends Error {}

/** `vectors` in `towns`, all of them or a Stop: what is done stays in `dir` and is gone on with. */
async function play(
	dir: string,
	vectors: readonly Candidate[],
	towns: readonly string[],
	spent: Spent,
	plan: Plan
) {
	const cases = fitCases(towns);
	const jobs = jobsFor(vectors, cases);
	const from = spent.ms;
	const left = plan.wallMs - from;
	if (left <= 0) throw new Stop('the time is up');
	// The batch counts its own sittings too: it is to end when the whole does.
	const own = join(dir, 'spent.json');
	const before = existsSync(own) ? Number(JSON.parse(readFileSync(own, 'utf8')).ms) : 0;
	const got = await runBatch<TrialJob, TrialResult>(jobs, {
		...{ workers: BOUNDS.workers, dir, wallMs: before + left }
	});
	if (got.missing.length) throw new Stop(`the time is up with ${got.missing.length} runs to go`);
	const stagings = staged(cases);
	const by = rowsBy(got.results);
	const directed = resultOf('directed', cases, stagings, by.get('directed')!, null);
	if (directed.score === null) throw new Error(`Directed: ${directed.why.slice(0, 3).join('; ')}`);
	const ranked = vectors
		.map((v): Scored => {
			const { card: _, ...r } = resultOf(
				...(['candidate', cases, stagings, by.get(v.key)!, directed.card] as const)
			);
			void _;
			return { ...v, ...r };
		})
		.sort(rank);
	return { ranked, directed, by, cases, stagings, runs: jobs.length, ms: spent.ms - from };
}

async function search(dir: string, lockFile: string, plan: Plan): Promise<State> {
	outsideGit(dir);
	heldLock(lockFile);
	const { code, revision } = codeNow();
	const had = load(dir);
	let s: State = had ?? {
		...{ lock: LOCK, code, revision, node: process.version, plan },
		searches: plan.seeds.map((rng) => ({ rng, history: [] })),
		...{ clocks: [], sittings: 0, replay: null, runoff: null, stop: null }
	};
	for (const [k, now] of Object.entries({ code, node: process.version, plan }))
		if (JSON.stringify(s[k as 'code' | 'node' | 'plan']) !== JSON.stringify(now))
			throw new Error(`${dir} was begun with another ${k}: not gone on with`);
	if (s.runoff || s.stop) return s;
	const keep = (more: Partial<State>) => save(dir, (s = { ...s, ...more }));
	const spent = new Spent(join(dir, 'elapsed.json'));
	keep({ sittings: s.sittings + 1 });
	const clock = (of: string, { ms, runs }: { ms: number; runs: number }) => [
		...s.clocks,
		{ of, ms: Math.round(ms), runs }
	];
	const say = (text: string) => console.log(`${(spent.ms / 60_000).toFixed(1)} min: ${text}`);
	try {
		for (let g = 0; g < plan.generations; g++)
			for (let k = 0; k < s.searches.length; k++) {
				const { rng, history } = s.searches[k]!;
				if (history.length > g) continue;
				const next = populate(plan, history, rng);
				const towns = townsOf(plan, TOWNS, k, g);
				const got = await play(join(dir, `s${k}g${g}`), next.population, towns, spent, plan);
				const over: Generation = {
					...{ generation: g, towns, rng: next.rng, duplicates: next.duplicates },
					ranked: got.ranked
				};
				const searches = s.searches.map((o, n) =>
					n === k ? { rng: next.rng, history: [...history, over] } : o
				);
				keep({ searches, clocks: clock(`s${k}g${g}`, got) });
				const [best] = got.ranked;
				const hand = got.ranked.find((c) => c.lineage.how === 'reference')!;
				say(
					`search ${k + 1}, generation ${g + 1}: ${best!.key} ${best!.score?.toFixed(4)}, by hand ${hand.score?.toFixed(4)}, Directed ${got.directed.score?.toFixed(4)}`
				);
				// The least has to fit, by the pace so far: what is left of the searches, the replay and the runoff.
				const sum = (f: (c: State['clocks'][number]) => number) =>
					s.clocks.reduce((n, c) => n + f(c), 0);
				const perTown = (vectors: number) => (vectors + 1) * fitCases([TOWNS[0]!]).length;
				const left = plan.generations * s.searches.length - s.clocks.length;
				const runs =
					(left + 1) * plan.towns * perTown(plan.vectors) +
					(plan.runoff[1] - plan.runoff[0]) * perTown(1 + s.searches.length);
				const wants = (runs * sum((c) => c.ms)) / sum((c) => c.runs);
				if (spent.ms + wants > plan.wallMs)
					throw new Stop(
						`${runs} runs want ${Math.round(wants / 60_000)} min, and there are ${Math.round((plan.wallMs - spent.ms) / 60_000)}`
					);
			}

		if (!s.replay) {
			const [k, g] = plan.replay;
			const was = s.searches[k]!.history;
			const from = was.slice(0, g);
			const next = populate(plan, from, from.at(-1)!.rng);
			const again = await play(join(dir, 'replay'), next.population, was[g]!.towns, spent, plan);
			const first = new Map(was[g]!.ranked.map((c) => [c.key, JSON.stringify(c)]));
			const differ = again.ranked.flatMap((c, n) =>
				first.get(c.key) === JSON.stringify(c) && was[g]!.ranked[n]!.key === c.key ? [] : [c.key]
			);
			const same = !differ.length && next.rng === was[g]!.rng;
			keep({
				replay: { search: k, generation: g, same, runs: again.runs, differ },
				clocks: clock('replay', again)
			});
			say(`search ${k + 1}, generation ${g + 1} again: ${same ? 'the same' : 'NOT the same'}`);
			if (!same) throw new Stop('a generation did not come out the same from its checkpoint');
		}

		const finalists = s.searches.flatMap((o) => finalistOf(o.history) ?? []);
		const only = finalists.filter((c, n) => finalists.findIndex((o) => o.key === c.key) === n);
		if (!only.length) throw new Stop('no search ended with one better than the hand-set one');
		const hand = s.searches[0]!.history[0]!.ranked.find((c) => c.lineage.how === 'reference')!;
		const towns = TOWNS.slice(...plan.runoff);
		const got = await play(join(dir, 'runoff'), [hand, ...only], towns, spent, plan);
		const { ranked, directed } = got;
		const by = ranked.find((c) => c.lineage.how === 'reference')!;
		const others = ranked.filter((c) => c !== by);
		const plain = { score: directed.score, axes: directed.axes, why: [], guards: {}, digest: '' };
		const pick = pickOf(others, plain, by);
		keep({
			runoff: {
				...{ towns, finalists: ranked, pick: pick?.key ?? null },
				barred: Object.fromEntries(others.map((c) => [c.key, barredBy(c, plain, by)]))
			},
			clocks: clock('runoff', got)
		});
		say(`runoff: ${pick ? `${pick.key} goes to validation` : 'nobody goes to validation'}`);
	} catch (e) {
		if (!(e instanceof Stop)) throw e;
		keep({ stop: e.message });
		say(`stopped: ${e.message}`);
	} finally {
		spent.stop();
	}
	return s;
}

// ---- What came of it ----

const round = (n: number | null | undefined) => (n == null ? null : Math.round(n * 1e4) / 1e4);
const rounded = (o: Readonly<Record<string, number>>) =>
	Object.fromEntries(Object.entries(o).map(([k, v]) => [k, round(v)]));

/** Every generation as it was, small enough to keep. Read from what was played; plays nothing. */
export function ledger(dir: string) {
	const s = load(dir);
	if (!s) throw new Error(`${dir}: no search there`);
	const rowsIn = (name: string, vectors: readonly Candidate[], towns: readonly string[]) => {
		const cases = fitCases(towns);
		const { results, missing } = keptIn<TrialResult>(join(dir, name), jobsFor(vectors, cases));
		if (missing) throw new Error(`${name}: ${missing} runs are not there`);
		return { by: rowsBy(results), cases };
	};
	const line = (c: Scored, opp: ReturnType<typeof opportunities>) => ({
		...{ key: c.key, ...c.lineage, score: round(c.score), axes: rounded(c.axes) },
		...{ guards: rounded(c.guards), digest: c.digest.slice(0, 16), why: c.why.slice(0, 3) },
		...{ vector: c.vector, choices: opp.choices, bySight: opp.bySight, chose: opp.chose }
	});
	const novel = s.searches.map((o) => {
		const all = new Set(o.history.flatMap((g) => g.ranked.map((c) => c.key)));
		return all.size - 1;
	});
	const searches = s.searches.map((o, k) => ({
		seed: s.plan.seeds[k],
		generations: o.history.map((g) => {
			// The order they were bred in does not matter: jobs are hashed sorted.
			const { by, cases } = rowsIn(`s${k}g${g.generation}`, g.ranked, g.towns);
			const stagings = staged(cases);
			const directed = resultOf('directed', cases, stagings, by.get('directed')!, null);
			const chances: Record<string, number> = {};
			for (const c of directed.card.cells)
				if (c.scored) chances[c.kind] = (chances[c.kind] ?? 0) + c.scored.of;
			return {
				...{ generation: g.generation, towns: g.towns, duplicates: g.duplicates },
				...{ stagings: stagingsHash(stagings).slice(0, 16), chances },
				directed: { score: round(directed.score), axes: rounded(directed.axes) },
				ranked: g.ranked.map((c) => line(c, opportunities(by.get(c.key)!)))
			};
		})
	}));
	let runoff = null;
	if (s.runoff) {
		const { finalists, towns, pick, barred } = s.runoff;
		const { by, cases } = rowsIn('runoff', finalists, towns);
		const stagings = staged(cases);
		const hand = finalists.find((c) => c.lineage.how === 'reference')!;
		const less = (c: Scored) => ({
			directed: differences(
				...([['candidate', 'directed'], cases, stagings, by.get(c.key)!] as const),
				by.get('directed')!
			),
			hand: differences(
				...([['candidate', 'candidate'], cases, stagings, by.get(c.key)!] as const),
				by.get(hand.key)!
			)
		});
		const directed = resultOf('directed', cases, stagings, by.get('directed')!, null);
		runoff = {
			...{ towns, pick, barred, runs: cases.length * (finalists.length + 1) },
			directed: { score: round(directed.score), axes: rounded(directed.axes) },
			ranked: finalists.map((c) => ({
				...line(c, opportunities(by.get(c.key)!)),
				artifact: weightsHash(weightsFor(c.vector)),
				less: less(c)
			}))
		};
	}
	const spentMs = Number(JSON.parse(readFileSync(join(dir, 'elapsed.json'), 'utf8')).ms);
	return {
		...{ lock: s.lock, revision: s.revision, code: s.code, node: s.node, plan: s.plan },
		...{ spentMs, sittings: s.sittings, clocks: s.clocks, stop: s.stop, novel },
		runs: s.clocks.reduce((n, c) => n + c.runs, 0),
		...{ searches, replay: s.replay, runoff }
	};
}

/** `key`'s candidate, wherever in the search it was. */
export function candidateIn(dir: string, key: string): Scored {
	const all = load(dir)?.searches.flatMap((o) => o.history.flatMap((g) => g.ranked)) ?? [];
	const c = all.find((o) => o.key === key);
	if (!c) throw new Error(`${dir} has no vector called ${key}`);
	return c;
}

async function main([verb, ...args]: readonly string[]) {
	const after = (word: string) => args[args.indexOf(word) + 1];
	const said = (word: string) => (args.includes(word) ? after(word) : undefined);
	const dir = said('--dir') ?? 'test-results/colony';
	if (verb === 'search') {
		const lock = said('--lock') ?? 'tools/invid/swarm/v2/scorecard.locked.json';
		const s = await search(dir, lock, args.includes('--smoke') ? SMOKE : PLAN);
		if (s.stop) process.exitCode = 1;
		return;
	}
	if (verb === 'report') {
		const text = `${JSON.stringify(ledger(dir), null, '\t')}\n`;
		const out = said('--out');
		return out ? writeWhole(out, text) : console.log(text);
	}
	if (verb === 'vector')
		return console.log(
			JSON.stringify(weightsFor(candidateIn(dir, said('--key') ?? '').vector), null, '\t')
		);
	throw new Error('search, report or vector');
}
if (process.argv[1] === FILE) await main(process.argv.slice(2));
