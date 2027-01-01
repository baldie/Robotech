/**
 * The colony v2 evaluation and readiness gate (#4069; ../colony-v2.md §§6-10).
 *
 * Follows frozen readiness rules: with no qualified, validated candidate in the locked
 * manifest, protected splits (`final` and `reserve`) stay strictly sealed and `diagnose`
 * delivers the development-only diagnosis across matched production cohorts (crossing social
 * and command inputs independently), 24-town chains of three, separate over-cap stress probes
 * (20 and 50 Scouts), and development-ground rehearsal of the validation/final/reserve scripts.
 *
 *   npx tsx tools/invid/swarm/v2/final.ts readiness
 *   npx tsx tools/invid/swarm/v2/final.ts run --split final          # refuses while unready
 *   npx tsx tools/invid/swarm/v2/final.ts diagnose --dir test-results/colony-eval --out tools/invid/swarm/v2/final.results.json
 *   npx tsx tools/invid/swarm/v2/final.ts report --dir test-results/colony-eval --out tools/invid/swarm/v2/final.results.json
 */
import { fork, type ChildProcess } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { REFERENCE } from '../../../../src/core/earth/instincts';
import { codeNow, outsideGit, writeWhole } from '../optimize.checkpoint';
import type { ColonyArm } from '../colony.arms';
import { revision } from '../runner';
import { BOUNDS, workersFor } from './batch';
import {
	readinessOf,
	summarizeDiagnosis,
	type CostsSummary,
	type DiagnosisReport,
	type RehearsalSplitSummary,
	type StressProbeRow,
	type ValidationSummary
} from './final.report';
import type { EvalJob, EvalResult, FromEvalWorker, ToEvalWorker } from './final.worker';
import type { Manifest, Pin, Shut } from './scorecard.manifest';
import {
	casesOf,
	CONTRASTS,
	KIND_NAMES,
	planOf,
	protocolHash,
	sha,
	STRESS,
	TOWNS,
	townNames,
	type Arm,
	type Case,
	type Split
} from './scorecard.plan';
import type { Staging } from './scorecard.staging';
import type { ChainReport } from './trial.cause';
import { HANDSET } from './trial.play';
import { groundOf, seedFor, stage } from './trial.sites';

const HERE = fileURLToPath(import.meta.url);
const V2_DIR = fileURLToPath(new URL('./', import.meta.url));
const WORKER = fileURLToPath(new URL('./final.worker.ts', import.meta.url));
const LOCK_FILE = fileURLToPath(new URL('./scorecard.locked.json', import.meta.url));
const SEARCH_RESULTS = fileURLToPath(
	new URL('../../../colony-search/results.json', import.meta.url)
);

/** One run in 16 is played twice with an alternate missing-player placeholder (BARS.audited wants 1/32). */
const AUDIT_EVERY = 16;

export const PRIMARY_ARMS: readonly Arm[] = [
	'directed',
	'reference',
	'candidate',
	'socialMuted',
	'orderMuted',
	'bothMuted'
];

export const STRESS_ARMS: readonly ColonyArm[] = [
	'directed',
	'reference',
	'social-muted',
	'orders-muted',
	'both-muted'
];

/** Pins of the current repo, matching pilot.ts and colony-search/lock.ts. */
export function currentPins(): Readonly<Record<Pin, string>> {
	const files = readdirSync(V2_DIR).filter(
		(f) => /^(trial|scorecard)\.[a-z.]*ts$/.test(f) && !f.includes('.test.')
	);
	const tools = files.sort().map((f) => [f, sha(readFileSync(join(V2_DIR, f), 'utf8'))]);
	return {
		game: codeNow().code,
		tools: sha(JSON.stringify(tools)),
		directed: sha(JSON.stringify(REFERENCE)),
		reference: sha(JSON.stringify([HANDSET.table, HANDSET.curious])),
		node: sha(process.version)
	};
}

export function loadLockedManifest(file = LOCK_FILE): Manifest {
	return JSON.parse(readFileSync(file, 'utf8')) as Manifest;
}

export function loadValidationSummary(file = SEARCH_RESULTS): ValidationSummary | null {
	if (!existsSync(file)) return null;
	const raw = JSON.parse(readFileSync(file, 'utf8')) as {
		validation?: {
			lock: string;
			key: string | null;
			artifact: string | null;
			better: boolean;
			learned: boolean;
			verdicts: { overall: { outcome: ValidationSummary['outcome']; why: readonly string[] } };
		};
	};
	const v = raw.validation;
	if (!v) return null;
	return {
		lock: v.lock,
		key: v.key,
		artifact: v.artifact,
		outcome: v.verdicts.overall.outcome,
		better: v.better,
		learned: v.learned,
		why: v.verdicts.overall.why
	};
}

// ---- Job builders (development towns only) ----

export function primaryJobs(towns: readonly string[]): {
	readonly cases: readonly Case[];
	readonly replacementCases: readonly Case[];
	readonly jobs: readonly EvalJob[];
} {
	const cases = casesOf('development', towns);
	const swap = CONTRASTS.replacement.swap!;
	const replacementCases = casesOf(
		'development',
		towns,
		[swap.treatment],
		CONTRASTS.replacement.kinds
	);
	const jobs: EvalJob[] = [];
	for (const arm of PRIMARY_ARMS) {
		cases.forEach((c, idx) => {
			jobs.push({
				kind: 'primary',
				id: `primary/${arm}/${c.id}`,
				town: c.town,
				case: c,
				arm,
				twice: idx % AUDIT_EVERY === 0
			});
		});
	}
	replacementCases.forEach((c, idx) => {
		jobs.push({
			kind: 'primary',
			id: `primary/candidate/${c.id}`,
			town: c.town,
			case: c,
			arm: 'candidate',
			twice: idx % AUDIT_EVERY === 0
		});
	});
	return { cases, replacementCases, jobs };
}

export function chainJobs(towns: readonly string[]): readonly EvalJob[] {
	const jobs: EvalJob[] = [];
	for (const total of [3, 5] as const) {
		const linked = casesOf('development', towns, [{ total, leaders: 0 }], ['relay']).filter(
			(c) => c.variant === 'linked'
		);
		const broken = casesOf('development', towns, [{ total, leaders: 0 }], ['relay']).filter(
			(c) => c.variant === 'broken'
		);
		linked.forEach((l, k) => {
			jobs.push({
				kind: 'chain',
				id: `chain/n${total}/${l.town}`,
				town: l.town,
				linked: l,
				broken: broken[k]!
			});
		});
	}
	return jobs;
}

/**
 * Rehearse `validation`, `final`, and `reserve` scripts on development ground (never opening
 * any protected town): every kind at 5 Invid, plus sizes 1 and 16 on player kinds (`encounter`,
 * `getaway`, `bait`, `passing`) where `bait-engine` failed in #4068.
 */
export function rehearsalJobs(devTowns: readonly string[]): readonly EvalJob[] {
	const jobs: EvalJob[] = [];
	const splits: readonly Shut[] = ['validation', 'final', 'reserve'];
	for (const split of splits) {
		for (const town of devTowns) {
			for (const kind of KIND_NAMES) {
				const plan = planOf(kind);
				const [family] = plan.families[split];
				const rng = parseInt(sha(`v2/${town}/${family}`).slice(0, 8), 16);
				const pops =
					plan.axis === null
						? plan.sizes
						: [plan.sizes.find((s) => s.total === 5) ?? plan.sizes[0]!];
				for (const pop of pops) {
					for (const variant of plan.variants) {
						const c: Case = {
							id: `${town}/${kind}/${variant}/n${pop.total}l${pop.leaders}`,
							split,
							town,
							kind,
							variant,
							family,
							rng,
							total: pop.total,
							leaders: pop.leaders,
							stress: false
						};
						for (const arm of ['directed', 'reference'] as const) {
							jobs.push({
								kind: 'rehearse',
								id: `rehearse/${split}/${arm}/${c.id}`,
								town,
								case: c,
								arm
							});
						}
					}
				}
			}
		}
	}
	return jobs;
}

/** Over-cap stress probes (20 and 50 Scouts), separate from primary verdicts. */
export function stressJobs(devTowns: readonly string[]): readonly EvalJob[] {
	const jobs: EvalJob[] = [];
	for (const town of devTowns) {
		for (const scouts of STRESS) {
			for (const arm of STRESS_ARMS) {
				jobs.push({
					kind: 'stress',
					id: `stress/colony/${town}/seen/n${scouts}/${arm}`,
					town,
					probe: 'colony',
					scenario: 'seen',
					scouts,
					soldiers: 0,
					arm,
					seconds: 120
				});
				jobs.push({
					kind: 'stress',
					id: `stress/encounter/${town}/ride/n${scouts}l1/${arm}`,
					town,
					probe: 'encounter',
					scenario: 'ride',
					scouts,
					soldiers: 1,
					arm,
					seconds: 90
				});
			}
		}
	}
	return jobs;
}

// ---- Bundled 4-worker pool with atomic checkpoints ----

async function bundleWorker(tempDir: string): Promise<string> {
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
				ssr: WORKER,
				outDir: tempDir,
				emptyOutDir: false,
				minify: false,
				target: 'node22',
				rollupOptions: { output: { entryFileNames: 'worker.mjs', codeSplitting: false } }
			}
		});
	} finally {
		if (env === undefined) delete process.env.NODE_ENV;
		else process.env.NODE_ENV = env;
	}
	const start = join(tempDir, 'start.mjs');
	writeFileSync(start, "import './worker.mjs';\n");
	return start;
}

interface KeptFile {
	readonly checksum: string;
	readonly result: EvalResult;
	readonly ms: number;
}
const resultFile = (dir: string, stageName: string, id: string) =>
	join(dir, stageName, 'results', `${sha(id).slice(0, 32)}.json`);

function readKept(
	dir: string,
	stageName: string,
	id: string
): { result: EvalResult; ms: number } | null {
	const file = resultFile(dir, stageName, id);
	if (!existsSync(file)) return null;
	try {
		const raw = JSON.parse(readFileSync(file, 'utf8')) as KeptFile;
		if (raw.checksum === sha(JSON.stringify(raw.result)) && raw.result.id === id)
			return { result: raw.result, ms: raw.ms };
	} catch {
		return null;
	}
	return null;
}

function writeKept(dir: string, stageName: string, result: EvalResult, ms: number) {
	const body = JSON.stringify(result);
	writeWhole(
		resultFile(dir, stageName, result.id),
		`${JSON.stringify({ checksum: sha(body), result, ms })}\n`
	);
}

interface StageRun {
	readonly results: readonly EvalResult[];
	readonly jobMs: Readonly<Record<string, number>>;
	readonly wallMs: number;
	readonly peakRssMb: number;
	readonly workers: number;
}

async function runStage(
	dir: string,
	stageName: string,
	jobs: readonly EvalJob[],
	askedWorkers: number
): Promise<StageRun> {
	outsideGit(dir);
	mkdirSync(join(dir, stageName, 'results'), { recursive: true });
	const t0 = performance.now();
	const got = new Map<string, EvalResult>();
	const jobMs: Record<string, number> = {};
	for (const j of jobs) {
		const had = readKept(dir, stageName, j.id);
		if (had) {
			got.set(j.id, had.result);
			jobMs[j.id] = had.ms;
		}
	}
	const left = jobs.filter((j) => !got.has(j.id));
	const ran = left.length;
	const workers = Math.min(workersFor(askedWorkers), ran);
	let peakRssMb = 0;

	if (workers > 0) {
		const temp = mkdtempSync(join(tmpdir(), `eval-${stageName}-`));
		const hands: { child: ChildProcess; town: string | null; over: boolean; err: string }[] = [];
		try {
			const entry = await bundleWorker(temp);
			let doneCount = got.size;
			const totalCount = jobs.length;
			await new Promise<void>((done, fail) => {
				let open = workers;
				const next = (town: string | null): EvalJob | null => {
					const own = left.findIndex((j) => j.town === town);
					const free = left.findIndex((j) => !hands.some((h) => h.town === j.town));
					return left.splice(own >= 0 ? own : Math.max(0, free), 1)[0] ?? null;
				};
				const give = (h: (typeof hands)[number]) => {
					const job = next(h.town);
					if (!job) {
						h.over = true;
						h.child.disconnect();
						if (!--open) done();
						return;
					}
					h.town = job.town;
					h.child.send({ job } satisfies ToEvalWorker);
				};
				for (let k = 0; k < workers; k++) {
					const child = fork(entry, [], {
						execArgv: [
							`--max-old-space-size=${BOUNDS.heapMb}`,
							`--max-semi-space-size=${BOUNDS.youngMb}`
						],
						stdio: ['ignore', 'ignore', 'pipe', 'ipc']
					});
					const h = { child, town: null as string | null, over: false, err: '' };
					hands.push(h);
					child.stderr!.on('data', (d) => (h.err = (h.err + String(d)).slice(-2000)));
					child.on('error', fail);
					child.on('exit', (code, by) => {
						if (!h.over) fail(new Error(`${stageName} worker exited (${by ?? code}): ${h.err}`));
					});
					child.on('message', (m: FromEvalWorker) => {
						try {
							if ('broken' in m) throw new Error(m.broken);
							if ('result' in m) {
								writeKept(dir, stageName, m.result, m.ms);
								got.set(m.result.id, m.result);
								jobMs[m.result.id] = m.ms;
								peakRssMb = Math.max(peakRssMb, Math.round(m.rssMb));
								doneCount++;
								if (doneCount % 100 === 0 || doneCount === totalCount)
									console.log(
										`[${stageName}] ${doneCount}/${totalCount} (${Math.round((performance.now() - t0) / 1000)}s)`
									);
							}
							give(h);
						} catch (e) {
							fail(e as Error);
						}
					});
				}
			});
		} finally {
			for (const h of hands) {
				h.child.removeAllListeners();
				h.child.on('error', () => {});
				h.child.kill();
			}
			rmSync(temp, { recursive: true, force: true });
		}
	}
	const wallMs = performance.now() - t0;
	const metaFile = join(dir, stageName, 'clock.json');
	const prev = existsSync(metaFile)
		? (JSON.parse(readFileSync(metaFile, 'utf8')) as {
				wallMs: number;
				peakRssMb: number;
				workers: number;
			})
		: { wallMs: 0, peakRssMb: 0, workers };
	const totalWallMs = ran > 0 ? prev.wallMs + wallMs : prev.wallMs;
	const totalPeak = Math.max(prev.peakRssMb, peakRssMb);
	if (ran > 0 || !existsSync(metaFile)) {
		writeWhole(
			metaFile,
			`${JSON.stringify({ wallMs: totalWallMs, peakRssMb: totalPeak, workers: workers || prev.workers })}\n`
		);
	}
	return {
		results: jobs.flatMap((j) => got.get(j.id) ?? []),
		jobMs,
		wallMs: totalWallMs,
		peakRssMb: totalPeak,
		workers: workers || prev.workers || askedWorkers
	};
}

function readStage(dir: string, stageName: string, jobs: readonly EvalJob[]): StageRun {
	const results: EvalResult[] = [];
	const jobMs: Record<string, number> = {};
	for (const j of jobs) {
		const had = readKept(dir, stageName, j.id);
		if (!had) throw new Error(`${stageName}: missing ${j.id}`);
		results.push(had.result);
		jobMs[j.id] = had.ms;
	}
	const metaFile = join(dir, stageName, 'clock.json');
	const meta = existsSync(metaFile)
		? (JSON.parse(readFileSync(metaFile, 'utf8')) as {
				wallMs: number;
				peakRssMb: number;
				workers: number;
			})
		: { wallMs: 0, peakRssMb: 0, workers: 1 };
	return { results, jobMs, ...meta };
}

function buildReport(
	towns: readonly string[],
	cases: readonly Case[],
	replacementCases: readonly Case[],
	primary: StageRun,
	chains: StageRun,
	stress: StageRun,
	rehearsal: StageRun
): DiagnosisReport {
	const stagings = new Map<string, Staging>();
	for (const c of [...cases, ...replacementCases]) {
		const seed = seedFor({ town: c.town, split: 'development' });
		const { fixture, faults } = stage(c, groundOf(seed));
		if (fixture && !faults.length) stagings.set(c.id, fixture.staging);
	}
	const rows = primary.results.flatMap((r) => (r.kind === 'primary' && r.row ? [r.row] : []));
	const chainsBySize: Record<number, ChainReport[]> = {};
	for (const r of chains.results) {
		if (r.kind === 'chain' && r.chain) {
			chainsBySize[r.size] = [...(chainsBySize[r.size] ?? []), r.chain];
		}
	}
	const stressRows: StressProbeRow[] = stress.results.flatMap((r) =>
		r.kind === 'stress' ? [r.stress] : []
	);
	const rehSplits: readonly Shut[] = ['validation', 'final', 'reserve'];
	const rehearsalSummaries: RehearsalSplitSummary[] = rehSplits.map((split) => {
		const own = rehearsal.results.filter(
			(r): r is Extract<EvalResult, { kind: 'rehearse' }> =>
				r.kind === 'rehearse' && r.split === split
		);
		return {
			split,
			planned: own.length,
			staged: own.filter((r) => r.staged).length,
			played: own.filter((r) => r.digest !== null).length,
			stageFaults: own.flatMap((r) => r.stageFaults.map((f) => `${r.caseId}: ${f}`)),
			broken: own.flatMap((r) => r.broken.map((f) => `${r.arm} ${r.caseId}: ${f}`)),
			hard: own.flatMap((r) => r.hard.map((f) => `${r.arm} ${r.caseId}: ${f}`)),
			strays: own.flatMap((r) => r.strays.map((f) => `${r.arm} ${r.caseId}: ${f}`))
		};
	});

	// Per-size mean ms on primary runs.
	const bySize = new Map<number, number[]>();
	for (const [id, ms] of Object.entries(primary.jobMs)) {
		const m = /\/n(\d+)l/.exec(id);
		if (!m) continue;
		const n = Number(m[1]);
		bySize.set(n, [...(bySize.get(n) ?? []), ms]);
	}
	const perSizeMeanMs = Object.fromEntries(
		[...bySize]
			.sort(([a], [b]) => a - b)
			.map(([n, list]) => [String(n), Math.round(list.reduce((a, b) => a + b, 0) / list.length)])
	);
	const primaryWallSeconds = Math.round((primary.wallMs / 1000) * 10) / 10;
	const costs: CostsSummary = {
		workers: primary.workers,
		primaryWallSeconds,
		primaryRuns: rows.length,
		primaryRunsPerHour:
			primaryWallSeconds > 0 ? Math.round((rows.length / primaryWallSeconds) * 3600) : 0,
		primaryPeakWorkerRssMb: primary.peakRssMb,
		chainsWallSeconds: Math.round((chains.wallMs / 1000) * 10) / 10,
		stressWallSeconds: Math.round((stress.wallMs / 1000) * 10) / 10,
		rehearsalWallSeconds: Math.round((rehearsal.wallMs / 1000) * 10) / 10,
		perSizeMeanMs
	};

	const rev = revision();
	const manifest = loadLockedManifest();
	const validation = loadValidationSummary();
	if (!validation) throw new Error('tools/colony-search/results.json validation summary missing');

	return summarizeDiagnosis({
		generatedAt: new Date().toISOString(),
		revision: rev.revision,
		dirty: rev.dirty,
		node: rev.node,
		protocol: protocolHash(),
		manifest,
		validation,
		pins: currentPins(),
		towns,
		cases,
		replacementCases,
		stagings,
		rows,
		chainsBySize,
		stressRows,
		rehearsal: rehearsalSummaries,
		costs
	});
}

// ---- CLI ----

async function main(args: readonly string[]) {
	const [cmd = 'readiness', ...rest] = args;
	const said = (flag: string, fallback: string) => {
		const idx = rest.indexOf(flag);
		return idx >= 0 && rest[idx + 1] !== undefined ? rest[idx + 1]! : fallback;
	};

	if (cmd === 'readiness') {
		const manifest = loadLockedManifest(said('--lock', LOCK_FILE));
		const validation = loadValidationSummary();
		const readiness = readinessOf({ manifest, validation, pins: currentPins() });
		console.log(JSON.stringify(readiness, null, '\t'));
		return;
	}

	if (cmd === 'run') {
		const split = said('--split', 'final') as Split;
		if (split === 'development') throw new Error('Use `diagnose` for development-only evaluation');
		const manifest = loadLockedManifest(said('--lock', LOCK_FILE));
		const validation = loadValidationSummary();
		const readiness = readinessOf({ manifest, validation, pins: currentPins() });
		if (!readiness.ready) {
			console.error(
				`Protected split '${split}' stays sealed. Frozen readiness gate failed:\n- ${readiness.reasons.join('\n- ')}`
			);
			process.exitCode = 1;
			return;
		}
		throw new Error(
			'Protected evaluation runner is only invoked after a validated, lock-matching artifact is picked'
		);
	}

	const dir = said('--dir', 'test-results/colony-eval');
	const out = said('--out', join(dir, 'final.results.json'));
	const workers = Number(said('--workers', String(BOUNDS.workers)));
	const devAll = townNames('development');
	const primaryTowns = devAll.slice(0, TOWNS.played.development);
	const stressTowns = devAll.slice(0, 3);
	const rehearsalTowns = devAll.slice(0, 4);

	const { cases, replacementCases, jobs: pJobs } = primaryJobs(primaryTowns);
	const cJobs = chainJobs(devAll);
	const sJobs = stressJobs(stressTowns);
	const rJobs = rehearsalJobs(rehearsalTowns);

	if (cmd === 'diagnose') {
		console.log(
			`Development-only diagnosis (protected splits remain sealed): ` +
				`primary=${pJobs.length}, chains=${cJobs.length}, stress=${sJobs.length}, rehearsal=${rJobs.length}, workers=${workers}`
		);
		const primary = await runStage(dir, 'primary', pJobs, workers);
		const chains = await runStage(dir, 'chains', cJobs, workers);
		const stress = await runStage(dir, 'stress', sJobs, workers);
		const rehearsal = await runStage(dir, 'rehearsal', rJobs, workers);
		const report = buildReport(
			primaryTowns,
			cases,
			replacementCases,
			primary,
			chains,
			stress,
			rehearsal
		);
		writeWhole(out, `${JSON.stringify(report, null, '\t')}\n`);
		console.log(`Wrote ${out}`);
		console.log(
			`protectedSealed=${report.readiness.protectedSealed}, claims=${JSON.stringify(report.claims)}`
		);
		return;
	}

	if (cmd === 'report') {
		const primary = readStage(dir, 'primary', pJobs);
		const chains = readStage(dir, 'chains', cJobs);
		const stress = readStage(dir, 'stress', sJobs);
		const rehearsal = readStage(dir, 'rehearsal', rJobs);
		const report = buildReport(
			primaryTowns,
			cases,
			replacementCases,
			primary,
			chains,
			stress,
			rehearsal
		);
		writeWhole(out, `${JSON.stringify(report, null, '\t')}\n`);
		console.log(`Wrote ${out}`);
		return;
	}

	throw new Error(`Unknown command '${cmd}'. Use readiness, run, diagnose, or report.`);
}

if (process.argv[1] === HERE) void main(process.argv.slice(2));
