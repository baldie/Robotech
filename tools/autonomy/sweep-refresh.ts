// The merge sweep's own refresh (#1415). Since stuck labelling began on 12 Dec,
// most stuck PRs were only behind `main`, or clashed on baseline PNGs or
// append-only files, which `npm run pr:refresh` (#1189) already resolves. So the
// sweep does that round itself, as soon as it sees such a PR, instead of
// waiting 30 minutes for `stuck` and a builder:
//
//   1. Plan: each open `issue-*` PR, oldest first, whose mergeable_state is
//      `behind` or `dirty` (or `unstable` with every red check `cancelled`,
//      #1443; or one ready `clean` PR when main's newest `ci` run was killed
//      with its parts cancelled and none failed, #4535), that does not already
//      hold main's head, has no live
//      follow-up builder on it (#1182), was not already tried at this PR head
//      and this main head, and whose `ci` and `visual` are not still running
//      (#3805: a push would cancel them). At most MAX_PER_RUN a run.
//   2. Refresh each in one full checkout (refresh-merge.ts, shared with
//      pr:refresh): merge main's planned head, take main's baseline PNGs, keep
//      both sides of the append-only files, typecheck, format and lint
//      (`ci:fast --no-tests`, installing the deps when the lockfile changed),
//      commit, push. Never a rebase or a force. The tests are left to the CI
//      the push starts, which must be green to merge anyway: running them here
//      too took 18 min a PR and the job was killed on its second (#3805).
//   3. A code conflict or a red check stops it (pr:refresh's exit 2): the PR
//      gets `stuck` at once, with the cause, so Tower starts a follow-up. Any
//      other failure gets a short note and no label; it is tried again when
//      main or the branch moves.
//
// `dirty` is not trusted on its own: GitHub's mergeability ignores the `union`
// merge driver .gitattributes gives Taste.md and CutList.md, so it calls a PR
// that only appends to them `dirty` while `git merge` is clean (PR #1412). The
// real merge decides.
//
// The push must start CI, so the workflow checks out with the Robotech Runner
// app token: a push made with GITHUB_TOKEN starts no workflows. Without the app
// key the workflow skips this pass.
//
// Plain Node 26 (erasable TypeScript, node: and the sweep's modules only), as
// merge-sweep.ts. Needs GH_TOKEN and GH_REPO, and a full clone (fetch-depth 0)
// whose `origin` pushes with that token. SWEEP_REFRESH_MAX overrides the cap.
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { npmSpawn } from '../npm-spawn.ts';
import { DAVID_ID } from './agent-comment.ts';
import { ensureDeps } from './deps-stamp.ts';
import { HELD_LABEL } from './labels.ts';
import {
	checksGreen,
	githubDeps,
	isAgentPr,
	isRed,
	LONG_WAIT_MS,
	onlyCancelledRed,
	REQUIRED_CHECKS,
	STUCK_LABEL,
	type CheckRun,
	type OpenPr
} from './merge-sweep.ts';
import { culpritShas, isCulprit, settledRun } from './merge-batch.ts';
import { countCalls, plainFetch, type Send } from './github-calls.ts';
import { patientFetch } from './rate-limit.ts';
import { checkOutBranch, mergeMain, pushBranch, Stop } from './refresh-merge.ts';
import { liveLease, ticketView } from './status.ts';

/** A busy main must not turn each sweep into a long queue of refreshes. */
export const MAX_PER_RUN = 2;
/** The mergeable states a refresh can fix. */
export const REFRESH_STATES = ['behind', 'dirty'] as const;

// --- Markers ----------------------------------------------------------------

export interface RefreshMark {
	head: string;
	main: string;
	/** `stopped` (labelled stuck) or `failed` (could not run). */
	outcome: string;
}

const MARK = /<!-- sweep-refresh: (\S+) (\S+) (\S+) -->/g;

/** The refresh attempts recorded on a PR, oldest first. */
export function refreshMarks(comments: readonly { body: string }[]): RefreshMark[] {
	return comments.flatMap((c) =>
		[...c.body.matchAll(MARK)].map((m) => ({ head: m[1]!, main: m[2]!, outcome: m[3]! }))
	);
}

export interface PrComment {
	body: string;
	/** Written by David (a cloud builder shows as him, #1064) or a bot. */
	trusted: boolean;
}

/**
 * Whether a follow-up builder holds a live lease on the PR (#1182; the same
 * rule as dispatch.ts): its status comment (#1414), or the last trusted old
 * tag, is a follow-up lease not yet run out. Its builder is on the branch, so
 * the sweep keeps off it.
 */
export function followUpLive(comments: readonly PrComment[], now: Date): boolean {
	const view = ticketView(comments.map((c) => ({ author: '', body: c.body, trusted: c.trusted })));
	return liveLease(view.followUp, now) !== null;
}

// --- The decision -------------------------------------------------------------

/**
 * The required check still running on a head, or null (#3805). `ci` and
 * `visual` are created only once all their parts (`ci fast`, `visual 1/3`) are
 * done (#1116), so parts with no required check yet also mean it is running.
 * A check that never started is not waited for (GitHub runs no CI on a head
 * that conflicts), nor one older than LONG_WAIT_MS, which GitHub left hanging
 * (#1973).
 */
export function runningCheck(runs: readonly CheckRun[], now: Date): string | null {
	const newest = new Map<string, CheckRun>();
	for (const r of runs) {
		const seen = newest.get(r.name);
		if (!seen || r.id > seen.id) newest.set(r.name, r);
	}
	const recent = [...newest.values()]
		.map(settledRun)
		.filter((r) => !r.startedAt || !(now.getTime() - Date.parse(r.startedAt) > LONG_WAIT_MS));
	for (const name of REQUIRED_CHECKS) {
		const family = recent.filter((r) => r.name === name || r.name.startsWith(`${name} `));
		const going = family.find((r) => r.status !== 'completed');
		if (going) return `${going.name} ${going.status}`;
		if (family.length > 0 && !newest.has(name)) return `${name} not reported yet`;
	}
	return null;
}

/**
 * Whether main's newest `ci` run on its head completed with no result (at least
 * one `ci` check or part was `cancelled`, none is still running or green, and no
 * `ci` or `visual` check or part really failed, #4535). When true, `mainAllows`
 * holds every stale-base PR until something else merges or batches, so the
 * refresh brings one ready PR onto main for its own CI to test.
 */
export function mainCiKilled(runs: readonly CheckRun[]): boolean {
	const newest = new Map<string, CheckRun>();
	for (const r of runs) {
		const seen = newest.get(r.name);
		if (!seen || r.id > seen.id) newest.set(r.name, r);
	}
	const latest = [...newest.values()].map(settledRun);
	const isCi = (name: string) => name === 'ci' || name.startsWith('ci ');
	const isVisual = (name: string) => name === 'visual' || name.startsWith('visual ');
	const ciRuns = latest.filter((r) => isCi(r.name));
	if (ciRuns.length === 0) return false;
	const ci = ciRuns.find((r) => r.name === 'ci');
	if (ci?.status === 'completed' && ci.conclusion === 'success') return false;
	const workflowRuns = latest.filter((r) => isCi(r.name) || isVisual(r.name));
	if (workflowRuns.some((r) => r.status !== 'completed')) return false;
	if (workflowRuns.some((r) => isRed(r) && r.conclusion !== 'cancelled')) return false;
	return ciRuns.some((r) => r.conclusion === 'cancelled');
}

export type RefreshPlan = { kind: 'refresh'; reason: string } | { kind: 'skip'; reason: string };

/** Whether the sweep should refresh one PR now. */
export function decideRefresh(input: {
	pr: OpenPr;
	repo: string;
	draft: boolean;
	mergeableState: string;
	/** The head now (the listing may be stale). */
	headSha: string;
	mainSha: string;
	/** Commits main has that the head lacks (compare API `behind_by`). */
	behindBy: number;
	marks: readonly RefreshMark[];
	followUp: boolean;
	/**
	 * Every red check on the head is `cancelled` (#1443): an `unstable` PR then
	 * needs only a push to run its checks again, so it is refreshed too.
	 */
	cancelledOnly?: boolean;
	/** The required check still running on the head (`runningCheck`, #3805). */
	running?: string | null;
	/**
	 * Main's newest `ci` run on `mainSha` completed with no result (parts
	 * cancelled, none failed, #4535): a ready `clean` PR behind main is
	 * refreshed so its own CI tests the combination.
	 */
	mainCiKilled?: boolean;
	/** Whether the PR's required checks (`ci` and `visual`) are green (#4535). */
	checksGreen?: boolean;
	/** Labels on the PR now; falls back to `pr.labels`. */
	labels?: readonly string[];
	/** Named culprit of a red merge batch at `headSha` (#1776). */
	culprit?: boolean;
}): RefreshPlan {
	if (!isAgentPr(input.pr, input.repo) || input.draft) {
		return { kind: 'skip', reason: 'not an agent PR' };
	}
	if (input.headSha !== input.pr.headSha) return { kind: 'skip', reason: 'head moved' };
	const unstableCancelled = input.mergeableState === 'unstable' && input.cancelledOnly === true;
	const cleanOnKilledMain = input.mergeableState === 'clean' && input.mainCiKilled === true;
	if (
		!unstableCancelled &&
		!cleanOnKilledMain &&
		!(REFRESH_STATES as readonly string[]).includes(input.mergeableState)
	) {
		return { kind: 'skip', reason: `mergeable_state ${input.mergeableState}` };
	}
	if (cleanOnKilledMain) {
		const labels = input.labels ?? input.pr.labels ?? [];
		if (labels.includes(HELD_LABEL)) return { kind: 'skip', reason: 'held' };
		if (labels.includes(STUCK_LABEL)) return { kind: 'skip', reason: 'stuck' };
		if (input.culprit) return { kind: 'skip', reason: 'named culprit of a red merge batch' };
		if (input.checksGreen !== true)
			return { kind: 'skip', reason: 'required checks are not green' };
	}
	if (input.behindBy <= 0) return { kind: 'skip', reason: "already holds main's head" };
	if (input.followUp) return { kind: 'skip', reason: 'a follow-up builder is on it' };
	if (input.marks.some((m) => m.head === input.headSha && m.main === input.mainSha)) {
		return { kind: 'skip', reason: 'already tried at this head and this main' };
	}
	if (input.running) {
		return { kind: 'skip', reason: `its checks are still running (${input.running})` };
	}
	if (unstableCancelled) {
		return {
			kind: 'refresh',
			reason: 'its only red checks were cancelled; a merge of main runs them again'
		};
	}
	if (cleanOnKilledMain) {
		return {
			kind: 'refresh',
			reason: `main's ci run was killed (parts cancelled, none failed); behind main by ${input.behindBy}`
		};
	}
	return input.mergeableState === 'behind'
		? { kind: 'refresh', reason: `behind main by ${input.behindBy}` }
		: {
				kind: 'refresh',
				reason: 'conflicts with main on GitHub; the merge tells PNG and append-only files from code'
			};
}

export type Outcome =
	| { kind: 'pushed'; resolved: string[] }
	| { kind: 'current' }
	| { kind: 'stuck'; cause: string }
	| { kind: 'failed'; reason: string };

/** What a refresh came to: its result, or what it threw. */
export function outcomeOf(
	r: { merged: boolean; resolved?: string[] } | { error: unknown }
): Outcome {
	if ('error' in r) {
		const msg = r.error instanceof Error ? r.error.message : String(r.error);
		return r.error instanceof Stop
			? { kind: 'stuck', cause: msg }
			: { kind: 'failed', reason: msg };
	}
	return r.merged ? { kind: 'pushed', resolved: r.resolved ?? [] } : { kind: 'current' };
}

// --- What it says on the PR ---------------------------------------------------

const clip = (s: string, n = 400) => (s.length > n ? `${s.slice(0, n)}…` : s);

export function stuckRefreshComment(head: string, main: string, cause: string): string {
	return [
		`<!-- sweep-refresh: ${head} ${main} stopped -->`,
		`Stuck: the merge sweep tried to bring this PR up to date with \`main\` (\`${main.slice(0, 7)}\`) and stopped:`,
		'',
		`- **${clip(cause)}**`,
		'',
		'Baseline PNGs and append-only files it resolves itself (#1415), so this needs a builder. ' +
			'Labelled `stuck` so Tower starts a follow-up with `tools/autonomy/follow-up-brief.md`. ' +
			'The label comes off on the next commit, or when the PR is green and clean.',
		'',
		'---',
		'_Merge sweep refresh (#1415)_'
	].join('\n');
}

export function failedRefreshComment(head: string, main: string, reason: string): string {
	return [
		`<!-- sweep-refresh: ${head} ${main} failed -->`,
		`The merge sweep could not refresh this PR onto \`main\` (\`${main.slice(0, 7)}\`): ${clip(reason)}`,
		'',
		'Not labelled: it tries again when `main` or this branch moves.',
		'',
		'---',
		'_Merge sweep refresh (#1415)_'
	].join('\n');
}

// --- The pass -------------------------------------------------------------------

export interface RefreshDeps {
	repo: string;
	now(): Date;
	log(line: string): void;
	listOpenPrs(): Promise<OpenPr[]>;
	getPr(
		n: number
	): Promise<{ headSha: string; mergeableState: string; draft: boolean; labels?: string[] }>;
	mainSha(): Promise<string>;
	behindBy(sha: string): Promise<number>;
	prComments(n: number): Promise<PrComment[]>;
	/**
	 * Check runs for a commit: read for an `unstable` PR (#1443), a PR to refresh
	 * (#3805), and `mainSha` once when a `clean` PR could unstick a killed main
	 * (#4535).
	 */
	checkRuns(sha: string): Promise<CheckRun[]>;
	ensureLabel(): Promise<void>;
	addLabel(n: number): Promise<void>;
	comment(n: number, body: string): Promise<void>;
	/**
	 * Records the stuck key in the PR's status comment (#1414), where the stuck
	 * pass reads it: a new commit takes the label off.
	 */
	recordStuck(n: number, key: string): Promise<void>;
	/** Merges `mainSha` into the branch and pushes; throws Stop for a builder. */
	refresh(ref: string, mainSha: string): Promise<{ merged: boolean; resolved?: string[] }>;
}

export interface Refreshed {
	number: number;
	outcome: Outcome;
}

/** Plans and runs this sweep's refreshes. Never throws: a failure only skips that PR. */
export async function runRefreshPass(
	deps: RefreshDeps,
	max: number = MAX_PER_RUN
): Promise<Refreshed[]> {
	const now = deps.now();
	const mainSha = await deps.mainSha();
	const prs = (await deps.listOpenPrs())
		.filter((pr) => isAgentPr(pr, deps.repo))
		.sort((a, b) => a.number - b.number);
	const picked: { pr: OpenPr; headSha: string; reason: string }[] = [];
	let mainKilled: boolean | null = null;
	const isMainKilled = async (): Promise<boolean> => {
		if (mainKilled !== null) return mainKilled;
		try {
			mainKilled = mainCiKilled(await deps.checkRuns(mainSha));
		} catch (e) {
			deps.log(`main ${mainSha.slice(0, 7)}: could not read check runs, ${(e as Error).message}`);
			mainKilled = false;
		}
		return mainKilled;
	};
	let killedMainPicked = false;
	for (const pr of prs) {
		if (picked.length >= max) break;
		try {
			const fresh = await deps.getPr(pr.number);
			const labels = fresh.labels ?? pr.labels ?? [];
			// The cheap reads first: most PRs are neither behind nor dirty.
			let runs = fresh.mergeableState === 'unstable' ? await deps.checkRuns(fresh.headSha) : null;
			const cancelledOnly = runs !== null && onlyCancelledRed(runs);
			const tryKilledMain =
				fresh.mergeableState === 'clean' &&
				!fresh.draft &&
				fresh.headSha === pr.headSha &&
				!labels.includes(HELD_LABEL) &&
				!labels.includes(STUCK_LABEL) &&
				!killedMainPicked &&
				(await isMainKilled());
			if (tryKilledMain) runs = await deps.checkRuns(fresh.headSha);
			const green = runs !== null && checksGreen(runs).green;
			const quick = decideRefresh({
				pr,
				repo: deps.repo,
				draft: fresh.draft,
				mergeableState: fresh.mergeableState,
				headSha: fresh.headSha,
				mainSha,
				behindBy: 1,
				marks: [],
				followUp: false,
				cancelledOnly,
				mainCiKilled: tryKilledMain,
				checksGreen: green,
				labels
			});
			if (quick.kind === 'skip') continue;
			runs ??= await deps.checkRuns(fresh.headSha);
			const comments = await deps.prComments(pr.number);
			const culprit =
				tryKilledMain && isCulprit(fresh.headSha, culpritShas(comments.filter((c) => c.trusted)));
			const plan = decideRefresh({
				pr,
				repo: deps.repo,
				draft: fresh.draft,
				mergeableState: fresh.mergeableState,
				headSha: fresh.headSha,
				mainSha,
				behindBy: await deps.behindBy(fresh.headSha),
				marks: refreshMarks(comments),
				followUp: followUpLive(comments, now),
				cancelledOnly,
				running: runningCheck(runs, now),
				mainCiKilled: tryKilledMain,
				checksGreen: green,
				labels,
				culprit
			});
			if (plan.kind === 'skip') {
				deps.log(`#${pr.number}: no refresh, ${plan.reason}`);
				continue;
			}
			if (tryKilledMain) killedMainPicked = true;
			picked.push({ pr, headSha: fresh.headSha, reason: plan.reason });
		} catch (e) {
			deps.log(`#${pr.number}: refresh check failed, ${(e as Error).message}`);
		}
	}
	if (picked.length === 0) {
		deps.log('no PR to refresh');
		return [];
	}

	const out: Refreshed[] = [];
	let labelReady = false;
	for (const { pr, headSha, reason } of picked) {
		const ref = pr.headRef ?? '';
		deps.log(`#${pr.number}: refreshing ${ref} onto main ${mainSha.slice(0, 7)} (${reason})`);
		let outcome: Outcome;
		try {
			outcome = outcomeOf(await deps.refresh(ref, mainSha));
		} catch (error) {
			outcome = outcomeOf({ error });
		}
		out.push({ number: pr.number, outcome });
		try {
			if (outcome.kind === 'pushed') {
				const how = outcome.resolved.length ? `, resolved ${outcome.resolved.join(', ')}` : '';
				deps.log(`#${pr.number}: merged main and pushed${how}`);
			} else if (outcome.kind === 'current') {
				deps.log(`#${pr.number}: already up to date`);
			} else if (outcome.kind === 'stuck') {
				if (!labelReady) {
					await deps.ensureLabel();
					labelReady = true;
				}
				await deps.addLabel(pr.number);
				await deps.recordStuck(pr.number, `${headSha} refresh`);
				await deps.comment(pr.number, stuckRefreshComment(headSha, mainSha, outcome.cause));
				deps.log(`#${pr.number}: stuck, ${outcome.cause}`);
			} else {
				await deps.comment(pr.number, failedRefreshComment(headSha, mainSha, outcome.reason));
				deps.log(`#${pr.number}: refresh failed, ${outcome.reason}`);
			}
		} catch (e) {
			deps.log(`#${pr.number}: could not report the refresh, ${(e as Error).message}`);
		}
	}
	return out;
}

// --- For the workflow -------------------------------------------------------------

function sh(cmd: 'npm', args: string[], echo = true): { status: number; out: string } {
	const s = npmSpawn(cmd, args);
	const r = spawnSync(s.command, s.args, {
		encoding: 'utf8',
		shell: s.shell,
		env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1' },
		maxBuffer: 256 * 1024 * 1024
	});
	const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
	if (echo) process.stdout.write(out);
	return { status: r.status ?? 1, out };
}

/** The real refresh: this checkout, the deps installed on demand, git pushing with the app token. */
export function localRefresh(cwd: string, log: (line: string) => void) {
	return async (ref: string, mainSha: string) => {
		checkOutBranch(cwd, ref);
		const r = mergeMain({
			cwd,
			ref,
			base: mainSha,
			log,
			check: 'npm run ci:fast -- --no-tests',
			ciFast: () => {
				ensureDeps((cmd, args) => sh(cmd, args).status, cwd);
				return sh('npm', ['run', 'ci:fast', '--', '--no-tests']);
			},
			// No test runs, so none can time out: a red check is always a stop.
			runAlone: () => ({ status: 1, output: '' })
		});
		if (r.merged) pushBranch(cwd, ref);
		return r.merged ? { merged: true, resolved: r.resolved } : { merged: false };
	};
}

export function githubRefreshDeps(
	repo: string,
	token: string,
	cwd: string,
	send: Send = plainFetch
): RefreshDeps {
	const base = githubDeps(repo, token, undefined, patientFetch(send));
	async function api<T>(path: string): Promise<T> {
		const res = await send(`https://api.github.com/repos/${repo}${path}`, {
			headers: {
				Accept: 'application/vnd.github+json',
				Authorization: `Bearer ${token}`,
				'X-GitHub-Api-Version': '2022-11-28',
				'User-Agent': 'robotech-merge-sweep'
			}
		});
		if (!res.ok) throw new Error(`GET ${path}: ${res.status} ${(await res.text()).slice(0, 300)}`);
		return (await res.json()) as T;
	}
	return {
		repo,
		now: base.now,
		log: base.log,
		listOpenPrs: () => base.listOpenPrs(),
		getPr: (n) => base.getPr(n),
		checkRuns: (sha) => base.checkRuns(sha),
		ensureLabel: () => base.ensureLabel(),
		addLabel: (n) => base.addLabel(n),
		comment: (n, body) => base.comment(n, body),
		recordStuck: (n, key) => base.recordStuck(n, key),
		async mainSha() {
			return (await api<{ sha: string }>('/commits/main')).sha;
		},
		async behindBy(sha) {
			return (await api<{ behind_by: number }>(`/compare/main...${sha}`)).behind_by;
		},
		async prComments(n) {
			type Raw = { body?: string; user: { id: number; type: string } | null };
			const out: PrComment[] = [];
			for (let page = 1; page <= 10; page++) {
				const rows = await api<Raw[]>(`/issues/${n}/comments?per_page=100&page=${page}`);
				for (const r of rows) {
					out.push({
						body: r.body ?? '',
						trusted: r.user?.id === DAVID_ID || r.user?.type === 'Bot'
					});
				}
				if (rows.length < 100) break;
			}
			return out;
		},
		refresh: localRefresh(cwd, base.log)
	};
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const repo = process.env['GH_REPO'];
	const token = process.env['GH_TOKEN'];
	if (!repo || !token) throw new Error('GH_REPO and GH_TOKEN must be set');
	const max = Number(process.env['SWEEP_REFRESH_MAX'] ?? MAX_PER_RUN);
	// Printed however the run ends (#2975).
	const calls = countCalls();
	process.on('exit', () => console.log(calls.line()));
	const done = await runRefreshPass(
		githubRefreshDeps(repo, token, process.cwd(), calls.send),
		Number.isInteger(max) && max >= 0 ? max : MAX_PER_RUN
	);
	console.log(
		done.length
			? `refreshed ${done.map((d) => `#${d.number} (${d.outcome.kind})`).join(', ')}`
			: 'refreshed none'
	);
}
