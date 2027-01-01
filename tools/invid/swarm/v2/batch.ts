/**
 * Many encounters at once (#4051): up to four processes, each with a bounded heap and a few
 * towns kept (./scene), playing jobs that owe each other nothing. What comes back is in the
 * order asked for and the same however many workers there were and whoever played what.
 *
 *   npx tsx tools/invid/swarm/v2/batch.ts --jobs jobs.json --dir test-results/swarm-v2/run --workers 4
 *   npx tsx tools/invid/swarm/v2/batch.ts --jobs jobs.json --only <id>     # one of them again, alone
 *
 * With a `dir` each result is a file, written whole. The same command goes on from there,
 * and refuses if the code, Node or the jobs are not those it was begun with.
 */
import { fork, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { codeNow, outsideGit, writeWhole } from '../optimize.checkpoint';
import { played, sha, type Job, type Result } from './encounter';
import type { FromWorker, Settings, ToWorker } from './worker';

/** What it needs to know of a job, a runner's (./encounter) or a colony case's (./trial.job): its name, and whose town it wants. */
export interface Work {
	readonly id: string;
	readonly case: { readonly town: number | string };
}
export interface Made {
	readonly id: string;
	readonly audited: boolean;
}

export const BOUNDS = {
	workers: 4,
	/** A worker's old heap and young heap, MB: past the first it is stopped by V8, not by the machine. */
	heapMb: 1024,
	youngMb: 32,
	/** What a worker may come to in all, MB, when working out how many there is room for. */
	workerMb: 1400,
	/** Towns a worker keeps. */
	scenes: 2,
	/** One job in this many is played again on a town of its own, and has to come out the same. */
	audit: 16,
	/** One encounter may take this long, ms. */
	jobMs: 5 * 60_000,
	/** No job is begun after this, ms, all sittings together. */
	wallMs: 2 * 3_600_000
} as const;

export interface Options {
	readonly workers?: number;
	readonly dir?: string;
	readonly audit?: number;
	readonly scenes?: number;
	readonly wallMs?: number;
	readonly jobMs?: number;
	readonly signal?: AbortSignal;
	/** v1's way, for a yardstick: the sources as they are, and a new town for every run. */
	readonly plain?: boolean;
}
export interface Stats {
	readonly workers: number;
	readonly wallMs: number;
	/** Making the workers' program, and the longest any worker took to be ready. */
	readonly bundleMs: number;
	readonly startMs: number;
	/** What the workers spent on jobs, together, and this process on keeping results. */
	readonly busyMs: number;
	readonly keepMs: number;
	/** The most each worker ever held, and this process, MB. */
	readonly rssMb: readonly number[];
	readonly ownRssMb: number;
	readonly played: number;
	readonly resumed: number;
	readonly audited: number;
	readonly scenes: { readonly laid: number; readonly lent: number; readonly changed: number };
	/** How long each job played this time took, ms. */
	readonly jobMs: Readonly<Record<string, number>>;
}
export interface Batch<R extends Made = Result> {
	/** In the order asked for. One not begun in time is in `missing`, and nowhere else. */
	readonly results: readonly R[];
	readonly missing: readonly string[];
	/** All sittings together. */
	readonly spentMs: number;
	readonly stats: Stats;
}

/** How many workers there is room for: never more than asked, than `BOUNDS`, or than the machine has. */
export function workersFor(
	asked: number,
	cores = availableParallelism(),
	freeMb = process.availableMemory() / 2 ** 20
): number {
	if (!(Number.isInteger(asked) && asked >= 1 && asked <= BOUNDS.workers))
		throw new Error(`1 to ${BOUNDS.workers} workers, not ${asked}`);
	return Math.max(1, Math.min(asked, cores, Math.floor(freeMb / BOUNDS.workerMb)));
}

// ---- What it is kept as ----

interface Begun {
	readonly schema: 'invid-swarm-batch';
	readonly version: 1;
	readonly revision: string;
	readonly code: string;
	readonly node: string;
	/** Of the jobs, whatever order they came in. */
	readonly jobs: string;
}
const jobsHash = (jobs: readonly Work[]) =>
	sha(JSON.stringify(jobs.map((j) => sha(JSON.stringify(j))).sort()));

const fileOf = (dir: string, id: string) => join(dir, 'results', `${sha(id).slice(0, 32)}.json`);
/** What is kept of `id` in `dir`; null for nothing, and for a file that is not whole: that one is played again. */
function readKept<R extends Made>(dir: string, id: string): R | null {
	const file = fileOf(dir, id);
	if (!existsSync(file)) return null;
	try {
		const { checksum, result } = JSON.parse(readFileSync(file, 'utf8')) as {
			checksum: string;
			result: R;
		};
		return checksum === sha(JSON.stringify(result)) && result.id === id ? result : null;
	} catch {
		return null;
	}
}
/** `jobs` as they were played in `dir`, by whatever code that was, which `begun` says. Nothing is played or written. */
export function keptIn<R extends Made>(dir: string, jobs: readonly Work[]) {
	const file = join(dir, 'begun.json');
	if (!existsSync(file)) throw new Error(`${dir}: nothing was played there`);
	const begun = JSON.parse(readFileSync(file, 'utf8')) as Begun;
	if (begun.jobs !== jobsHash(jobs)) throw new Error(`${dir} has other jobs in it`);
	const results = jobs.flatMap((j) => readKept<R>(dir, j.id) ?? []);
	return { begun, results, missing: jobs.length - results.length };
}

class Store<R extends Made> {
	private readonly before: number;
	constructor(
		private readonly dir: string,
		jobs: readonly Work[]
	) {
		outsideGit(dir);
		mkdirSync(join(dir, 'results'), { recursive: true });
		const now: Begun = {
			...{ schema: 'invid-swarm-batch', version: 1, ...codeNow() },
			...{ node: process.version, jobs: jobsHash(jobs) }
		};
		const file = join(dir, 'begun.json');
		if (!existsSync(file)) writeWhole(file, `${JSON.stringify(now, null, '\t')}\n`);
		const was = JSON.parse(readFileSync(file, 'utf8')) as Begun;
		for (const k of ['schema', 'version', 'code', 'node', 'jobs'] as const)
			if (was[k] !== now[k])
				throw new Error(
					`${dir} was begun with another ${k} (at ${was.revision}): not gone on with`
				);
		const spent = join(dir, 'spent.json');
		this.before = existsSync(spent) ? Number(JSON.parse(readFileSync(spent, 'utf8')).ms) : 0;
		if (!(Number.isFinite(this.before) && this.before >= 0))
			throw new Error(`${spent}: no time spent in it`);
	}
	get spentBefore(): number {
		return this.before;
	}
	read(id: string): R | null {
		return readKept<R>(this.dir, id);
	}
	keep(result: R) {
		const body = JSON.stringify(result);
		writeWhole(fileOf(this.dir, result.id), `{"checksum":"${sha(body)}","result":${body}}\n`);
	}
	spend(ms: number) {
		writeWhole(join(this.dir, 'spent.json'), `${JSON.stringify({ ms })}\n`);
	}
}

// ---- The workers' program ----

const HERE = fileURLToPath(import.meta.url);
const WORKER = fileURLToPath(new URL('./worker.ts', import.meta.url));

/**
 * The worker as one file of plain JavaScript in `dir`. It starts in a fraction of the time, and
 * runs without the call `tsx` puts round every inner function to keep its name.
 */
async function bundled(dir: string): Promise<string> {
	const { build } = await import('vite');
	const env = process.env.NODE_ENV;
	try {
		await build({
			configFile: false,
			root: fileURLToPath(new URL('../../../../', import.meta.url)),
			logLevel: 'error',
			publicDir: false,
			ssr: { noExternal: true },
			build: {
				...{ ssr: WORKER, outDir: dir, emptyOutDir: false, minify: false, target: 'node22' },
				rollupOptions: { output: { entryFileNames: 'worker.mjs', codeSplitting: false } }
			}
		});
	} finally {
		if (env === undefined) delete process.env.NODE_ENV;
		else process.env.NODE_ENV = env;
	}
	// The tools run their own command when they are the file Node was started with: in one bundle all would be.
	const start = join(dir, 'start.mjs');
	writeFileSync(start, "import './worker.mjs';\n");
	return start;
}

interface Hand<J extends Work> {
	readonly child: ChildProcess;
	town: Work['case']['town'] | null;
	job: J | null;
	/** Told there is nothing more: it may go. */
	over: boolean;
	timer: NodeJS.Timeout | null;
	rssMb: number;
	scenes: Stats['scenes'];
	err: string;
}

/** `jobs`, played. Rejects if a worker dies, takes too long, or an audited run went another way. */
export async function runBatch<J extends Work = Job, R extends Made = Result>(
	jobs: readonly J[],
	options: Options = {}
): Promise<Batch<R>> {
	const from = performance.now();
	const { audit = BOUNDS.audit, scenes = BOUNDS.scenes, wallMs = BOUNDS.wallMs } = options;
	const { plain = false, jobMs = BOUNDS.jobMs, signal } = options;
	const ids = new Set<string>();
	for (const { id } of jobs) {
		if (ids.has(id)) throw new Error(`Two jobs are called ${id}`);
		ids.add(id);
	}
	const most = workersFor(options.workers ?? 1);
	const store = options.dir === undefined ? null : new Store<R>(options.dir, jobs);
	const before = store?.spentBefore ?? 0;
	const spent = () => before + performance.now() - from;

	const got = new Map<string, R>();
	for (const j of jobs) {
		const had = store?.read(j.id);
		if (had) got.set(j.id, had);
	}
	const resumed = got.size;
	const left = jobs.filter((j) => !got.has(j.id));
	const workers = Math.min(most, left.length);
	const took: Record<string, number> = {};
	let [bundleMs, startMs, keepMs] = [0, 0, 0];
	const hands: Hand<J>[] = [];

	if (workers) {
		const temp = mkdtempSync(join(tmpdir(), 'swarm-worker-'));
		// Time goes on being spent while the first job is played, and in a sitting that is killed.
		const clock = store && setInterval(() => store.spend(spent()), 5000);
		try {
			const entry = plain ? WORKER : await bundled(temp);
			bundleMs = performance.now() - from;
			const settings: Settings = { cold: plain, scenes, audit };
			const next = (h: Hand<J>): J | null => {
				if (signal?.aborted || spent() >= wallMs) return null;
				// Its own town again, else one nobody is at, else whatever is first.
				const own = left.findIndex((j) => j.case.town === h.town);
				const free = left.findIndex((j) => !hands.some((o) => o.town === j.case.town));
				return left.splice(own >= 0 ? own : Math.max(0, free), 1)[0] ?? null;
			};
			await new Promise<void>((done, fail) => {
				let open = workers;
				const give = (h: Hand<J>) => {
					h.job = next(h);
					if (!h.job) {
						h.over = true;
						h.child.disconnect();
						if (!--open) done();
						return;
					}
					h.town = h.job.case.town;
					const { id } = h.job;
					h.timer = setTimeout(() => fail(new Error(`${id}: not over after ${jobMs} ms`)), jobMs);
					h.child.send({ job: h.job } satisfies ToWorker<J>);
				};
				for (let k = 0; k < workers; k++) {
					const began = performance.now();
					const child = fork(entry, [], {
						execArgv: [
							`--max-old-space-size=${BOUNDS.heapMb}`,
							...(plain ? ['--import', 'tsx'] : [`--max-semi-space-size=${BOUNDS.youngMb}`])
						],
						stdio: ['ignore', 'ignore', 'pipe', 'ipc']
					});
					const h: Hand<J> = {
						...{ child, town: null, job: null, over: false, timer: null, rssMb: 0, err: '' },
						scenes: { laid: 0, lent: 0, changed: 0 }
					};
					hands.push(h);
					child.stderr!.on('data', (d) => (h.err = (h.err + String(d)).slice(-2000)));
					child.on('error', fail);
					child.on('exit', (code, by) => {
						if (!h.over)
							fail(
								new Error(
									`A worker stopped (${by ?? code}) at ${h.job?.id ?? 'its start'}: ${h.err}`
								)
							);
					});
					child.on('message', (m: FromWorker<R>) => {
						try {
							if ('broken' in m) throw new Error(m.broken);
							if ('ready' in m) startMs = Math.max(startMs, performance.now() - began);
							else {
								clearTimeout(h.timer!);
								const at = performance.now();
								store?.keep(m.result);
								store?.spend(spent());
								keepMs += performance.now() - at;
								got.set(m.result.id, m.result);
								took[m.result.id] = m.ms;
								[h.rssMb, h.scenes] = [m.rssMb, m.scenes];
							}
							give(h);
						} catch (e) {
							fail(e as Error);
						}
					});
					child.send({ settings } satisfies ToWorker);
				}
			});
		} finally {
			if (clock) clearInterval(clock);
			for (const h of hands) {
				if (h.timer) clearTimeout(h.timer);
				h.child.removeAllListeners();
				h.child.on('error', () => {});
				h.child.kill();
			}
			rmSync(temp, { recursive: true, force: true });
		}
	}
	store?.spend(spent());
	const all = (k: keyof Stats['scenes']) => hands.reduce((n, h) => n + h.scenes[k], 0);
	return {
		results: jobs.flatMap((j) => got.get(j.id) ?? []),
		missing: jobs.filter((j) => !got.has(j.id)).map((j) => j.id),
		spentMs: spent(),
		stats: {
			...{ workers, wallMs: performance.now() - from, bundleMs, startMs, keepMs },
			busyMs: Object.values(took).reduce((a, b) => a + b, 0),
			rssMb: hands.map((h) => Math.round(h.rssMb)),
			ownRssMb: Math.round(process.resourceUsage().maxRSS / 1024),
			...{ played: got.size - resumed, resumed },
			audited: [...got].filter(([id, r]) => id in took && r.audited).length,
			scenes: { laid: all('laid'), lent: all('lent'), changed: all('changed') },
			jobMs: took
		}
	};
}

async function main(args: readonly string[]) {
	const said = new Map<string, string>();
	for (let k = 0; k < args.length; k += 2) {
		if (!['--jobs', '--dir', '--workers', '--only'].includes(args[k]!) || args[k + 1] === undefined)
			throw new Error(`What is ${args[k]}?`);
		said.set(args[k]!, args[k + 1]!);
	}
	const [file, dir] = [said.get('--jobs'), said.get('--dir')];
	if (!file) throw new Error('Say --jobs');
	const jobs = JSON.parse(readFileSync(file, 'utf8')) as Job[];
	const only = said.get('--only');
	if (only !== undefined) {
		const job = jobs.find((j) => j.id === only);
		if (!job) throw new Error(`${file} has no job called ${only}`);
		console.log(JSON.stringify(played(job)));
		return;
	}
	if (!dir) throw new Error('Say --dir, or --only');
	const cancel = new AbortController();
	process.once('SIGINT', () => cancel.abort());
	const workers = Number(said.get('--workers') ?? 1);
	const { results, missing, spentMs, stats } = await runBatch(jobs, {
		...{ dir, workers, signal: cancel.signal }
	});
	const failed = results.filter((r) => r.failed !== null);
	for (const r of failed) console.error(`${r.id}: ${r.failed}`);
	const told: Partial<Stats> = { ...stats };
	delete (told as { jobMs?: unknown }).jobMs;
	const done = results.length;
	console.log(JSON.stringify({ done, failed: failed.length, missing, spentMs, ...told }));
	if (missing.length || failed.length) process.exitCode = 1;
}
if (process.argv[1] === HERE) void main(process.argv.slice(2));
