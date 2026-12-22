// `npm run pr:refresh -- <pr> [--no-wait]` (#1189): brings an agent PR up to
// date with main and re-accepts its own visual shots, without a builder round.
//
//   1. Merges origin/main into the PR's branch (a merge, never a rebase).
//   2. Resolves a conflict only in a baseline PNG (takes main's) or an
//      append-only file (keeps both sides' entries); any other conflicting
//      file stops it, with the merge aborted. Runs `npm run ci:fast`, commits,
//      pushes (never forced). If ci:fast failed only on test files that timed
//      out, runs each of those alone first; all passing counts as green
//      (#1356, ci-retry.ts).
//   3. Waits for that commit's `ci` and `visual`. If the only shots that fail
//      are ones this PR had already accepted in a commit of its own, takes the
//      CI renders of just those, commits, pushes, and lists them in one PR
//      comment with the run linked. Then waits once more for green.
//   4. Stops, leaving the PR for a follow-up builder, on a red `ci`, a shot
//      this PR never accepted, or anything it cannot read.
//
// Exit 0: green, or pushed with --no-wait. Exit 2: stopped, a follow-up is
// needed (the reason is printed). Exit 1: it could not run.
//
// Run it from a clean checkout of this repo (any branch; it switches). All
// GitHub calls go through the Robotech Runner app (app-token.ts), REST only.
// The rules are in refresh.ts, tested in refresh.test.ts; the checkout, merge
// and push are refresh-merge.ts, which the merge sweep shares (#1415).
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { npmSpawn, spawnFailure } from '../npm-spawn.ts';
import { shotSet } from '../visual/shots.ts';
import { CLOUD_FOOTER } from './agent-comment.ts';
import {
	acceptComment,
	afterMerge,
	BASELINE_DIR,
	checksDone,
	latest,
	ownShots,
	readArtifact,
	type CheckState
} from './refresh.ts';
import { checkOutBranch, mergeMain, pushBranch, Stop } from './refresh-merge.ts';

const REPO = 'baldie/Robotech';
const POLL_MS = 30_000;
const WAIT_MS = 60 * 60_000;
/** Accept rounds before it gives up: a second red after accepting is not a refresh. */
const MAX_ACCEPTS = 1;

const ENV = { ...process.env, GIT_LFS_SKIP_SMUDGE: '1' };

function run(
	cmd: string,
	args: string[],
	opts: { allowFail?: boolean; inherit?: boolean; echo?: boolean } = {}
): { status: number; out: string } {
	const spawn =
		cmd === 'npm' || cmd === 'npx' ? npmSpawn(cmd, args) : { command: cmd, args, shell: false };
	const r = spawnSync(spawn.command, spawn.args, {
		encoding: 'utf8',
		env: ENV,
		stdio: opts.inherit ? 'inherit' : 'pipe',
		shell: spawn.shell,
		maxBuffer: 256 * 1024 * 1024
	});
	const status = r.status ?? 1;
	if (opts.echo) {
		// Captured to be read, and shown as well: stdout and stderr together.
		const all = `${r.stdout ?? ''}${r.stderr ?? ''}`;
		process.stdout.write(all);
		return { status, out: all };
	}
	if (status !== 0 && !opts.allowFail) {
		throw new Error(`${cmd} ${args.join(' ')} failed: ${spawnFailure(r)}`);
	}
	if (r.error) console.error(`pr:refresh: ${cmd} ${args.join(' ')}: ${r.error.message}`);
	return { status, out: (r.stdout ?? '').trim() };
}

const git = (args: string[], allowFail = false) => run('git', args, { allowFail });

function gh(args: string[]): string {
	return run('npx', ['tsx', 'tools/autonomy/app-token.ts', 'gh', ...args]).out;
}

function api<T>(path: string): T {
	return JSON.parse(gh(['api', `repos/${REPO}/${path}`])) as T;
}

interface RawCheck extends CheckState {
	details_url: string | null;
}

function checkRuns(sha: string): RawCheck[] {
	return api<{ check_runs: RawCheck[] }>(`commits/${sha}/check-runs?per_page=100`).check_runs;
}

async function waitForChecks(sha: string): Promise<RawCheck[]> {
	const until = Date.now() + WAIT_MS;
	console.log(`waiting for ci and visual on ${sha.slice(0, 7)}…`);
	for (;;) {
		const runs = checkRuns(sha);
		if (checksDone(runs)) return runs;
		if (Date.now() > until)
			throw new Stop(`ci / visual on ${sha.slice(0, 7)} did not finish in an hour`);
		await sleep(POLL_MS);
	}
}

function filesUnder(dir: string): string[] {
	return readdirSync(dir, { recursive: true, encoding: 'utf8' }).map((f) => join(dir, f));
}

function comment(pr: number, body: string): void {
	const dir = mkdtempSync(join(tmpdir(), 'pr-refresh-'));
	try {
		const file = join(dir, 'body.json');
		writeFileSync(file, JSON.stringify({ body }));
		gh(['api', '-X', 'POST', `repos/${REPO}/issues/${pr}/comments`, '--input', file]);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

function checkOut(ref: string): void {
	checkOutBranch(process.cwd(), ref, ENV);
}

/** Merges main in, resolving what needs no judgement (refresh-merge.ts). True if it pushed a merge. */
function mergeAndPush(ref: string): boolean {
	const r = mergeMain({
		cwd: process.cwd(),
		ref,
		log: (line) => console.log(line),
		ciFast: () => run('npm', ['run', 'ci:fast'], { allowFail: true, echo: true }),
		runAlone: (file) => {
			const r = run('npm', ['test', '--', file], { allowFail: true, echo: true });
			return { status: r.status, output: r.out };
		},
		env: ENV
	});
	if (!r.merged) return false;
	push(ref);
	return true;
}

function push(ref: string): void {
	pushBranch(process.cwd(), ref, ENV);
	console.log(`pushed ${git(['rev-parse', '--short', 'HEAD']).out} to ${ref}`);
}

function visualRunId(runs: RawCheck[]): number | null {
	const m = /\/actions\/runs\/(\d+)/.exec(latest(runs, 'visual')?.details_url ?? '');
	return m ? Number(m[1]) : null;
}

/** The failing and unrendered shots of a run's `visual-diff` artifact, or undefined if unreadable. */
function readRun(
	runId: number,
	dir: string
): { failing: string[]; unrendered: string[] } | undefined {
	try {
		gh(['run', 'download', String(runId), '-n', 'visual-diff', '-D', dir]);
	} catch (e) {
		console.error((e as Error).message);
		return undefined;
	}
	return readArtifact(
		filesUnder(dir),
		shotSet(false).map((s) => s.name) // what CI renders: no phone shots (#1430)
	);
}

async function refresh(pr: number, wait: boolean): Promise<void> {
	type RawPr = {
		state: string;
		base: { ref: string };
		head: { ref: string; repo: { full_name: string } | null };
	};
	const info = api<RawPr>(`pulls/${pr}`);
	if (info.state !== 'open') throw new Error(`#${pr} is ${info.state}`);
	if (info.head.repo?.full_name !== REPO) throw new Error(`#${pr}'s branch is not in ${REPO}`);
	if (info.base.ref !== 'main') throw new Error(`#${pr} targets ${info.base.ref}, not main`);
	const ref = info.head.ref;

	checkOut(ref);
	const own = ownShots(
		git([
			'log',
			'--no-merges',
			'--format=',
			'--name-only',
			'origin/main..HEAD',
			'--',
			BASELINE_DIR
		]).out.split('\n')
	);
	console.log(`shots #${pr} accepted itself: ${own.join(', ') || 'none'}`);
	const merged = mergeAndPush(ref);
	if (!wait) {
		console.log(merged ? 'pushed; not waiting (--no-wait)' : 'nothing to merge');
		return;
	}

	const mergedSha = git(['rev-parse', 'HEAD']).out;
	let accepts = 0;
	for (;;) {
		const head = git(['rev-parse', 'HEAD']).out;
		const runs = await waitForChecks(head);
		const runId = visualRunId(runs);
		const dir = mkdtempSync(join(tmpdir(), 'pr-refresh-'));
		try {
			const visualRed = latest(runs, 'visual')?.conclusion === 'failure';
			const ciGreen = latest(runs, 'ci')?.conclusion === 'success';
			const artifact = visualRed && ciGreen && runId !== null ? readRun(runId, dir) : undefined;
			const next = afterMerge({ runs, own, ...(artifact ? { artifact } : {}) });
			if (next.kind === 'green') {
				console.log(`#${pr} is green at ${head.slice(0, 7)}`);
				return;
			}
			if (next.kind === 'wait') throw new Error(`checks not done: ${next.reason}`);
			if (next.kind === 'stop') throw new Stop(next.reason);
			if (accepts >= MAX_ACCEPTS || runId === null) {
				throw new Stop(`visual still red after re-accepting: ${next.shots.join(', ')}`);
			}
			for (const shot of next.shots) {
				const from = join(dir, `${shot}.actual.png`);
				if (!existsSync(from)) throw new Stop(`run ${runId} has no render of ${shot}`);
				copyFileSync(from, join(BASELINE_DIR, `${shot}.png`));
				git(['add', '--', join(BASELINE_DIR, `${shot}.png`)]);
			}
			git([
				'commit',
				'-m',
				`Re-accept ${next.shots.join(', ')} after merging main (pr:refresh, #1189)`,
				'-m',
				`CI renders from run ${runId}; this PR had accepted each shot before.`
			]);
			push(ref);
			accepts++;
			comment(
				pr,
				acceptComment({
					shots: next.shots,
					runId,
					runUrl: `https://github.com/${REPO}/actions/runs/${runId}`,
					mergedSha,
					// A cloud session posts as David whatever token it uses (#1064).
					...(process.env['CLAUDE_CODE_REMOTE'] ? { footer: CLOUD_FOOTER } : {})
				})
			);
			console.log(`re-accepted ${next.shots.join(', ')} from run ${runId}`);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	}
}

const args = process.argv.slice(2);
const pr = Number(args.find((a) => /^\d+$/.test(a)));
if (!Number.isInteger(pr) || pr <= 0) {
	console.error('usage: npm run pr:refresh -- <pr number> [--no-wait]');
	process.exit(1);
}
try {
	await refresh(pr, !args.includes('--no-wait'));
} catch (e) {
	if (e instanceof Stop) {
		console.error(`pr:refresh stopped: ${e.message}. Leave #${pr} for a follow-up builder.`);
		process.exit(2);
	}
	console.error(`pr:refresh: ${(e as Error).message}`);
	process.exit(1);
}
