/**
 * How fast the runner is (#4051): the same development encounters played v1's way ("cold":
 * sources through tsx, a new town for every run) and by ./batch as it is, at 1, 2 and 4 workers,
 * each checked to be the same runs; and where a run's time goes. ./README.md has what came of it.
 *
 *   npx tsx tools/invid/swarm/v2/bench.ts --out test-results/swarm-v2/bench.json
 *   npx tsx tools/invid/swarm/v2/bench.ts --quick
 *   npx tsx tools/invid/swarm/v2/bench.ts --profile
 *   npx tsx tools/invid/swarm/v2/bench.ts --jobs test-results/swarm-v2/jobs.json      # what it plays, for ./batch
 *   npx tsx tools/invid/swarm/v2/bench.ts --estimate test-results/swarm-v2/bench.json --per-town 5:6,16:2 --controls 2
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Session } from 'node:inspector/promises';
import { dirname } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { casesOf, seedsOf, townNames } from '../protocol';
import { revision } from '../runner';
import { groundOf, siteFor, stage } from '../scenarios';
import { BOUNDS, runBatch, type Batch } from './batch';
import { estimate, LEAST, type Pace } from './budget';
import { playJob, type Job } from './encounter';
import { Scenes } from './scene';

/** Kinds whose ground is found at once. `choke`, `blocked` and `escape` take some 4 s a town to find, and play alike. */
const KINDS = ['pursuit', 'tend', 'lost', 'decoy', 'cascade'];

/** Development encounters: `towns` of them, each kind at each size, as today's Directed mind. */
export function fixtures(towns: number, sizes: readonly number[], kinds = KINDS): Job[] {
	const seeds = seedsOf('development', { purpose: 'course' });
	return townNames('development')
		.slice(0, towns)
		.flatMap((town) => {
			const g = groundOf(seeds.get(town)!);
			return casesOf(
				'development',
				[town],
				sizes.map((total) => ({ total, leaders: 0 }))
			).flatMap((c): Job[] => {
				if (!kinds.includes(c.kind)) return [];
				const { site } = siteFor(c, 'main', g);
				if (!site || site.starts.length < c.total) return [];
				return [
					{
						...{ id: `${c.id}/C`, case: stage(c, 'main', site, g.seed, 'C') },
						watch: { role: c.role, total: c.total }
					}
				];
			});
		});
}

// ---- Where the time goes ----

/**
 * The innermost of these a sample is under says what it was spent on. V8 folds small functions into
 * their callers as it likes, so what is told of a run is one part, whoever of these is left to name it.
 */
const TOLD = 'facts, digest and events';
const PARTS: Readonly<Record<string, string>> = {
	...{ citySim: 'the town', mindedRules: 'the rules', beginRun: 'the start', stepRun: 'stepping' },
	...{ sink: TOLD, runCase: TOLD, run: TOLD, playJob: TOLD },
	'(garbage collector)': 'garbage'
};
async function profiled(work: () => void): Promise<Record<string, number>> {
	const session = new Session();
	session.connect();
	await session.post('Profiler.enable');
	await session.post('Profiler.start');
	work();
	const { profile } = await session.post('Profiler.stop');
	session.disconnect();
	const nodes = new Map(profile.nodes.map((n) => [n.id, n]));
	const over = new Map(profile.nodes.flatMap((n) => (n.children ?? []).map((k) => [k, n.id])));
	const out: Record<string, number> = {};
	profile.samples!.forEach((id, k) => {
		let at: number | undefined = id;
		while (at !== undefined && !(nodes.get(at)!.callFrame.functionName in PARTS)) at = over.get(at);
		const part = at === undefined ? 'other' : PARTS[nodes.get(at)!.callFrame.functionName]!;
		out[part] = (out[part] ?? 0) + profile.timeDeltas![k]! / 1000;
	});
	return Object.fromEntries(Object.entries(out).map(([p, ms]) => [p, Math.round(ms)]));
}

async function profile() {
	const jobs = fixtures(1, [5]);
	const scenes = new Scenes();
	// Once unmeasured, so neither is charged for the compiler.
	for (const j of jobs) playJob(j, scenes);
	const cold = await profiled(() => jobs.forEach((j) => playJob(j)));
	const warm = await profiled(() => jobs.forEach((j) => playJob(j, scenes)));
	console.log(JSON.stringify({ ...revision(), encounters: jobs.length, unit: 'ms', cold, warm }));
}

// ---- How many an hour ----

export interface Line {
	readonly how: 'cold' | 'optimized';
	readonly workers: number;
	readonly encounters: number;
	readonly seconds: number;
	readonly perHour: number;
	readonly startSeconds: number;
	readonly busySeconds: number;
	readonly keepSeconds: number;
	readonly audited: number;
	readonly peakMb: readonly number[];
	readonly ownMb: number;
	/** Encounters an hour of each size alone, had all been of it: by its share of the workers' time. */
	readonly pace: Pace;
}
const round = (v: number, by = 100) => Math.round(v * by) / by;

function lineOf(how: Line['how'], jobs: readonly Job[], { stats }: Batch): Line {
	const { wallMs, busyMs, jobMs } = stats;
	const size = (j: Job) => j.case.invid.length;
	const pace: Record<number, number> = {};
	for (const n of new Set(jobs.map(size))) {
		const own = jobs.filter((j) => size(j) === n);
		const share = own.reduce((ms, j) => ms + jobMs[j.id]!, 0) / busyMs;
		pace[n] = Math.round((own.length / (wallMs * share)) * 3_600_000);
	}
	return {
		...{ how, workers: stats.workers, encounters: jobs.length, seconds: round(wallMs / 1000) },
		perHour: Math.round((jobs.length / wallMs) * 3_600_000),
		startSeconds: round((stats.bundleMs + stats.startMs) / 1000),
		...{ busySeconds: round(busyMs / 1000), keepSeconds: round(stats.keepMs / 1000, 1000) },
		...{ audited: stats.audited, peakMb: stats.rssMb, ownMb: stats.ownRssMb, pace }
	};
}

const played = (quick: boolean) => fixtures(quick ? 1 : 2, quick ? [1, 5] : [1, 5, 16]);

async function measure(quick: boolean, out: string | undefined) {
	const from = performance.now();
	const jobs = played(quick);
	const stageSeconds = round((performance.now() - from) / 1000);
	let first: string | null = null;
	const lines: Line[] = [];
	for (const workers of quick ? [1, 4] : [1, 2, 4])
		for (const how of ['cold', 'optimized'] as const) {
			const batch = await runBatch(jobs, { workers, plain: how === 'cold' });
			if (batch.stats.workers !== workers)
				throw new Error(`Room for ${batch.stats.workers} workers, not ${workers}`);
			const bad = batch.results.find((r) => r.failed !== null);
			if (bad) throw new Error(`${bad.id}: ${bad.failed}`);
			const same = JSON.stringify(batch.results.map((r) => [r.id, r.outcome]));
			if ((first ??= same) !== same) throw new Error(`${how} at ${workers}: other runs`);
			const line = lineOf(how, jobs, batch);
			lines.push(line);
			process.stderr.write(`${JSON.stringify(line)}\n`);
		}
	const text = JSON.stringify({ ...revision(), stageSeconds, bounds: BOUNDS, lines }, null, '\t');
	if (out === undefined) return console.log(text);
	mkdirSync(dirname(out), { recursive: true });
	writeFileSync(out, `${text}\n`);
}

function budget(file: string, args: ReadonlyMap<string, string>) {
	const { lines } = JSON.parse(readFileSync(file, 'utf8')) as { lines: Line[] };
	const workers = Number(args.get('--workers') ?? BOUNDS.workers);
	const line = lines.find((l) => l.how === 'optimized' && l.workers === workers);
	if (!line) throw new Error(`${file} has nothing measured at ${workers} workers`);
	const perTown = Object.fromEntries(
		(args.get('--per-town') ?? '1:1,5:5,16:2').split(',').map((s) => s.split(':').map(Number))
	) as Record<number, number>;
	const count = (name: string, or: number) => Number(args.get(`--${name}`) ?? or);
	const plan = {
		...{
			starts: count('starts', LEAST.starts),
			generations: count('generations', LEAST.generations)
		},
		...{ vectors: count('vectors', LEAST.vectors), towns: count('towns', LEAST.towns) },
		...{ perTown, controls: count('controls', 1), spare: count('spare', 0.15) },
		wallMs: count('hours', LEAST.wallMs / 3_600_000) * 3_600_000
	};
	console.log(
		JSON.stringify({ workers, pace: line.pace, plan, ...estimate(plan, line.pace) }, null, '\t')
	);
}

const FLAGS = ['--quick', '--profile'];
const VALUES =
	'--out --jobs --estimate --workers --per-town --starts --generations --vectors --towns --controls --spare --hours'.split(
		' '
	);
async function main(args: readonly string[]) {
	const said = new Map<string, string>();
	for (let k = 0; k < args.length; k++) {
		const name = args[k]!;
		if (FLAGS.includes(name)) said.set(name, '');
		else if (VALUES.includes(name) && args[k + 1] !== undefined) said.set(name, args[++k]!);
		else throw new Error(`What is ${name}?`);
	}
	const file = said.get('--estimate');
	if (file !== undefined) return budget(file, said);
	if (said.has('--profile')) return profile();
	const jobs = said.get('--jobs');
	if (jobs !== undefined) {
		mkdirSync(dirname(jobs), { recursive: true });
		return writeFileSync(jobs, `${JSON.stringify(played(said.has('--quick')))}\n`);
	}
	return measure(said.has('--quick'), said.get('--out'));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) void main(process.argv.slice(2));
