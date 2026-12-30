// Tower's merge sweeper (#816), moved off David's PC into a scheduled workflow
// (.github/workflows/merge-sweep.yml) so a nightly Windows Update restart no
// longer stops it. Every 5 minutes it merges each green PR, oldest first:
//
//   1. open PRs, not drafts and not labelled `held` (either holds a PR), head
//      in this repo (a fork's head is never merged unattended);
//   2. mergeable_state `clean`, and the check runs `ci` and `visual` on the
//      head SHA both `success`;
//   3. under Vercel's daily deploy cap: the production builds Vercel actually
//      made in the last 24 h (#1014; skipped builds do not count), plus what
//      this run's merges may add, stay under 90. Without Vercel credentials it
//      falls back to main's first-parent commits in the last 24 h made
//      06:00-21:59 Pacific (overnight merges do not deploy, #944);
//   0. first it sets the `review` status from the reviewer's comment (#1635,
//      review-record.ts): the newest `Review of <sha7>: **Pass**` (or
//      `**Changes requested**`) comment with a follow-up-done marker, from
//      `baldie` or the app only, sets `success` (or `failure`) on the head
//      when <sha7> is the head, so a Pass merges in the same run;
//   4. the review gate (#1424, #2154, review-gate.ts): a PR built below the
//      Opus / equivalent frontier tier, an agent PR with no "Built by" line, or any PR touching
//      `src/core/` merges only once a trusted `review` commit status on its
//      head commit is `success`. Waiting on review is not stuck; a status it
//      cannot read holds the PR (fails closed);
//   5. the shot rule (#1444, shot-rule.ts): a PR that closes a `bug` issue
//      merges only once its body has a `decision-media` shot URL or a
//      `No shot: <reason>` line. Otherwise it gets one comment saying what is
//      missing and is not labelled `stuck`; labels it cannot read hold it;
//   6. main's own `ci` (#1678): while the newest completed `ci` run on main's
//      head is `failure`, it merges nothing but the fix (a `fix-main-*`
//      branch, or a PR whose body closes an open red-ci bug), one per run.
//      A PR whose head does not contain main's head is an untested
//      combination: it merges only while main's latest `ci` is green — or,
//      while main's own `ci` has not completed yet (and no `ci`/`visual` part
//      has failed), a completed, successful, non-reduced run of this repo's
//      `ci.yml` on a branch in this repo already passed `ci` and `visual` on
//      the exact same full git tree, with a head that contained main when it
//      was tested (#3647) — one a run, and the next waits for main's `ci` on
//      that merge. A PR already up to date merges at once.
//      Main unreadable: it merges nothing; a containment check that fails
//      reads as stale; a same-tree read error waits on main's `ci`;
//   7. a merge commit, pinned to the head SHA we checked, 30 s between merges;
//   8. merge batches (#1776, merge-batch.ts): when two or more PRs pass 1-6,
//      it tests them together first, on a `batch/*` branch (main plus each,
//      in queue order, at most 4) whose PR the ordinary pull_request CI
//      checks. Green: it merges each member as in 7, and main is then the
//      tested tree. Red: it tests the first half, down to one, and names the
//      culprit on its PR. While a batch runs nothing else merges; on a red
//      main the batch is closed and 6 applies. One ready PR: 6 as before.
//      A member that clashes with those already in drops out, and the next
//      ready game PR in queue order takes its place (#3888), through the same
//      gates, until the batch is full or none are left. PRs past the cap are
//      read only then. A batch testing suspects and a pipeline-lane batch (9)
//      are never refilled. The branch keeps the name it was planned with, so
//      read the members from the batch body, never from the branch name.
//   9. the pipeline lane (#1970): a ready PR whose every file is under
//      tools/autonomy/, tools/ci/, docs/direction/ or .claude/agents/ goes
//      before any new batch and alone, lowest number first, one a pass: merged
//      now when main allows it (6), else tested alone as a batch of one. It
//      never shares a batch with game PRs. The gates are the same; a running
//      batch is left to finish first.
//
// Then it flags stuck agent PRs (#1024): an `issue-*` PR that conflicts with
// main or has `ci` / `visual` red, untouched for 30 minutes, gets the `stuck`
// label and one comment (not a PR whose only failures are tests an open
// red-main bug names, #1678: it waits on that bug), so Tower's queue sweep starts a follow-up builder
// with tools/autonomy/follow-up-brief.md. The label comes off when the PR is
// green and clean or gets a new commit. A conflict whose clashing files are all
// baseline PNGs or append-only files is marked refreshable (#1189): its comment
// says `npm run pr:refresh -- <pr>` clears it without a builder round.
// The refresh itself, for PRs that are behind or conflict, is a second job of
// the same workflow (sweep-refresh.ts, #1415), which needs a full checkout.
//
// It also reports red `ci` runs on main and on PRs as bugs (#1536, red-main.ts).
//
// Last it looks for agent comments under David's name (#1064): a comment from
// the last day by `baldie` that was posted through an app or carries an agent
// marker, and lacks the cloud builder footer, gets the `stuck` label on its
// issue and one note, so a builder that forgot the footer is seen within the
// hour. Signed cloud comments are skipped: they are known, not a regression.
//
// Its last line says how many GitHub calls it made, by kind (#2975,
// github-calls.ts).
//
// Runs on plain Node 26 (erasable TypeScript, node: and globals only), as
// tools/release/catch-up.ts does. Needs GH_TOKEN and GH_REPO; VERCEL_TOKEN,
// VERCEL_ORG_ID and VERCEL_PROJECT_ID to count real deploys. Tokens are only
// ever sent in a request header, never printed.
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { BATCH_MINUTES } from '../release/batch.mjs';
import { isQuietHour, pacificHour } from '../release/quiet-hours.mjs';
import { countBuiltSince, vercelClient } from '../release/vercel.ts';
import { agentMarkerIn, CLOUD_FOOTER, DAVID_ID, hasAgentFooter } from './agent-comment.ts';
import { countCalls } from './github-calls.ts';
import { HELD_LABEL, LABELS } from './labels.ts';
import {
	BATCH_CAP,
	BATCH_NO_CI_MS,
	BATCH_TIMEOUT_MS,
	batchBody,
	batchOutcome,
	batchRef,
	batchTitle,
	culpritComment,
	culpritShas,
	isBatchRef,
	isCulprit,
	nextSuspects,
	parseBatchState,
	isPipelineOnly,
	planLane,
	settledRun,
	tddLines,
	type BatchMember,
	type BatchPr,
	type BatchState
} from './merge-batch.ts';
import { patientFetch } from './rate-limit.ts';
import { failingRun, redBugFor, redDeps, runRedCi, type RedBug } from './red-main.ts';
import { refreshable } from './refresh.ts';
import { runReviewRecordPass, type ReviewComment, type ReviewRecordDeps } from './review-record.ts';
import { STATUS_WRITERS, ticketView, writeStatus } from './status.ts';
import {
	REVIEW_CONTEXT,
	needsReview,
	planCarry,
	reviewAllows,
	reviewState,
	type CarryDeps,
	type ReviewGate,
	type ReviewStatus
} from './review-gate.ts';
import {
	BUG_LABEL,
	closedIssues,
	shotNoted,
	shotRule,
	shotRuleComment,
	type ShotGate
} from './shot-rule.ts';

/** Vercel Hobby allows 100 deploys a rolling day; David set the line at 90. */
export const DEPLOY_CAP = 90;
export const REQUIRED_CHECKS = ['ci', 'visual'] as const;
export const MERGE_GAP_MS = 30_000;
const DAY_MS = 86_400_000;

export interface OpenPr {
	number: number;
	draft: boolean;
	headSha: string;
	/** `owner/name` of the head branch's repo; null when the fork was deleted. */
	headRepo: string | null;
	/** Head branch name, e.g. `issue-1024`. */
	headRef?: string;
	labels?: string[];
	/** The PR body, read for its "Built by" line (#1424). */
	body?: string;
}

export interface CheckRun {
	id: number;
	name: string;
	status: string;
	conclusion: string | null;
	/** Link to the run; for an Actions job, `.../actions/runs/<run>/job/<job>`. */
	detailsUrl?: string | null;
	/** ISO-8601; with a conclusion it marks the run finished whatever `status` says (#1973). */
	completedAt?: string | null;
	/** ISO-8601, when the run started: the age of a long wait in the log (#1973). */
	startedAt?: string | null;
}

export interface MainCommit {
	sha: string;
	parents: string[];
	/** Committer date, ISO-8601: when it landed on main for a merge commit. */
	date: string;
}

/** PRs worth a closer look, oldest (lowest number) first; never a merge batch's own PR (#1776). */
export function candidates(prs: OpenPr[], repo: string): OpenPr[] {
	return prs
		.filter((pr) => !pr.draft && pr.headRepo === repo && !isBatchRef(pr.headRef))
		.sort((a, b) => a.number - b.number);
}

/** A check's latest run (a re-run has a higher id), settled (#1973). */
function latestRun(runs: CheckRun[], name: string): CheckRun | null {
	const latest = runs
		.filter((r) => r.name === name)
		.reduce<CheckRun | null>((a, r) => (a === null || r.id > a.id ? r : a), null);
	return latest && settledRun(latest);
}

/** A required check still running after this long gets its age in the log (#1973). */
export const LONG_WAIT_MS = 2 * 60 * 60_000;

/**
 * The required checks whose latest run has been running longer than
 * LONG_WAIT_MS, each as `visual in_progress for 48h`, so a run GitHub left
 * hanging shows up in the sweep's log (#1973).
 */
export function longWaits(runs: CheckRun[], now: Date): string[] {
	const out: string[] = [];
	for (const name of REQUIRED_CHECKS) {
		const latest = latestRun(runs, name);
		if (!latest || latest.status === 'completed' || !latest.startedAt) continue;
		const age = now.getTime() - Date.parse(latest.startedAt);
		if (!(age > LONG_WAIT_MS)) continue;
		out.push(`${name} ${latest.status} for ${Math.floor(age / 3_600_000)}h`);
	}
	return out;
}

/**
 * Whether each required check passed. A check that ran more than once (a
 * re-run) counts by its latest run, the one with the highest id.
 */
export function checksGreen(runs: CheckRun[]): { green: boolean; reason: string } {
	for (const name of REQUIRED_CHECKS) {
		const latest = latestRun(runs, name);
		if (!latest) return { green: false, reason: `no ${name} check` };
		if (latest.status !== 'completed') return { green: false, reason: `${name} ${latest.status}` };
		if (latest.conclusion !== 'success') {
			return { green: false, reason: `${name} ${latest.conclusion ?? 'no conclusion'}` };
		}
	}
	return { green: true, reason: 'ci and visual green' };
}

/**
 * main's first-parent commits in the 24 h before `now` that would have
 * deployed: those made outside quiet hours (06:00-21:59 Pacific). Walks parent
 * 0 from `headSha` through `commits`, stopping at the window's edge or the
 * first commit it was not given.
 */
export function deploysInLastDay(commits: MainCommit[], headSha: string, now: Date): number {
	const bySha = new Map(commits.map((c) => [c.sha, c]));
	const since = now.getTime() - DAY_MS;
	let count = 0;
	let at = bySha.get(headSha);
	while (at) {
		const t = Date.parse(at.date);
		if (!(t > since)) break;
		if (!isQuietHour(pacificHour(new Date(t)))) count++;
		const parent = at.parents[0];
		at = parent ? bySha.get(parent) : undefined;
	}
	return count;
}

/**
 * How many deploys this run's merge may add. Without batching every daytime
 * merge builds. With batching (#1014) a run's merges land within one batch
 * window, so they cost at most two builds between them: one at once if the
 * window is clear, and the catch-up of main's head. The first merge reserves
 * both; the rest add nothing.
 */
export function deploysAdded(mergedBefore: number, batchMinutes: number = BATCH_MINUTES): number {
	if (batchMinutes <= 0) return 1;
	return mergedBefore === 0 ? 2 : 0;
}

/** Merge only while this merge, too, stays under the cap. */
export function capAllows(deploys: number): boolean {
	return deploys + 1 < DEPLOY_CAP;
}

export type Verdict =
	{ merge: true; reason: string } | { merge: false; reason: string; stop?: boolean };

/** The whole decision for one PR, given what GitHub says about it now. */
export function decide(input: {
	mergeableState: string;
	headSha: string;
	checkedSha: string;
	runs: CheckRun[];
	deploys: number;
	/** The review gate (#1424); absent when not read yet. */
	review?: ReviewGate;
	/** The shot rule (#1444); absent when not read yet. */
	shots?: ShotGate;
}): Verdict {
	if (input.headSha !== input.checkedSha) {
		return { merge: false, reason: 'head moved since it was listed' };
	}
	if (input.mergeableState !== 'clean') {
		return { merge: false, reason: `mergeable_state ${input.mergeableState}` };
	}
	const checks = checksGreen(input.runs);
	if (!checks.green) return { merge: false, reason: checks.reason };
	const review = input.review ? reviewAllows(input.review) : null;
	if (review && !review.ok) return { merge: false, reason: review.reason };
	if (input.shots && !input.shots.ok) return { merge: false, reason: input.shots.reason };
	if (!capAllows(input.deploys)) {
		return {
			merge: false,
			stop: true,
			reason: `deploy cap: ${input.deploys} deploys in 24 h, cap ${DEPLOY_CAP}`
		};
	}
	return { merge: true, reason: review ? `${checks.reason}, ${review.reason}` : checks.reason };
}

// --- main's own ci (#1678) --------------------------------------------------

/** Main's head and its `ci`: red holds every merge but the fix; green lets one untested combination in. */
export interface MainState {
	head: string;
	/** The newest completed `ci` run on the head is `failure` (cancelled is not, #1443). */
	red: boolean;
	/** The latest `ci` run on the head finished `success`. */
	green: boolean;
	/** The latest run's status or conclusion, for the log; `none` with no run. */
	ci: string;
	/** True when main's own `ci` already completed (or a `ci`/`visual` part already failed). */
	settled?: boolean;
}

export const CI_WORKFLOW_PATH = '.github/workflows/ci.yml';

/** A workflow run of `ci.yml`, read to check whether main's tree already passed (#3647). */
export interface CiWorkflowRun {
	id: number;
	/** Workflow file path in the repo, e.g. `.github/workflows/ci.yml`. */
	path: string;
	/** `owner/name` of the repository the run belongs to. */
	repo: string;
	/** `owner/name` of the head branch's repository; null when a fork was deleted. */
	headRepo: string | null;
	/** Head branch name; null or empty when not on a branch. */
	headBranch: string | null;
	headSha: string;
	/** Full 40-char git tree SHA of `headSha`, or null when absent. */
	treeSha: string | null;
	status: string;
	conclusion: string | null;
	/** ISO time the run was created; a re-run keeps it, and tests the same merge. */
	createdAt: string;
}

/** One move of `main`: when, and the head it moved to (#3647). */
export interface MainMove {
	at: string;
	sha: string;
}

/** One job (and its steps) of a `ci.yml` workflow run (#3647). */
export interface WorkflowJob {
	id: number;
	name: string;
	status: string;
	conclusion: string | null;
	steps: { name: string; status: string; conclusion: string | null }[];
}

/** An earlier full `ci.yml` run that already passed on the exact same git tree (#3647). */
export interface TreeGreenHit {
	runId: number;
	headSha: string;
	headBranch: string;
	treeSha: string;
}

/** Reads used to check whether main's tree already passed full `ci` and `visual` (#3647). */
export interface MainTreeDeps {
	/** Full 40-char git tree SHA of commit `sha`. */
	treeOf(sha: string): Promise<string>;
	/** Recent `ci.yml` workflow runs for this repo. */
	recentCiRuns(): Promise<CiWorkflowRun[]>;
	/** Jobs (with steps) of `ci.yml` workflow run `runId`, latest attempt. */
	workflowJobs(runId: number): Promise<WorkflowJob[]>;
	/** The latest moves of `main`, newest first. */
	mainMoves(): Promise<MainMove[]>;
	/** Whether commit `sha` contains every commit of `mainSha`. */
	contains(sha: string, mainSha: string): Promise<boolean>;
}

const FULL_SHA = /^[0-9a-f]{40}$/i;
/** Cap on how many matching-tree runs have their jobs fetched in one lookup (#3647). */
const MAX_TREE_RUN_CHECKS = 3;

/**
 * Every job and full-run step that `.github/workflows/ci.yml` runs on a push
 * to `main` (#3647). A PR run that `tools/ci/scope.ts` reduced skips one or
 * more of these steps (their conclusion is `skipped`, not `success`), so
 * requiring every one to have completed `success` proves the run was full.
 */
export const FULL_CI_STEPS: Readonly<Record<string, readonly string[]>> = {
	ci: [],
	visual: [],
	'ci fast 1/2': ['Run npm run ci:fast -- --shard 1/2'],
	'ci fast 2/2': ['Run npm run ci:fast -- --shard 2/2'],
	'ci sweep 1/3': ['Sweeps (every one)'],
	'ci sweep 2/3': ['Sweeps (every one)'],
	'ci sweep 3/3': ['Sweeps (every one)'],
	'ci assets': ['Asset pipeline (tests, bake, drift check)'],
	'ci build': [
		'Run npm run build',
		'Run npm run credits:verify',
		'First-play budget',
		'Accessibility'
	],
	'visual 1/3': ['Run npm run build', 'Run npm run visual -- --shard 1/3'],
	'visual 2/3': ['Run npm run build', 'Run npm run visual -- --shard 2/3'],
	'visual 3/3': ['Run npm run build', 'Run npm run visual -- --shard 3/3'],
	'visual shadows': ['Run npm run build', 'Run npm run shadows']
};

/**
 * Completed, successful `ci.yml` runs on a branch in `repo` whose commit has
 * the exact same full 40-char git tree hash as `treeSha`, newest (highest id)
 * first (#3647). Rejects forks, other workflows, unfinished or non-success
 * runs, and missing or non-full tree hashes.
 */
export function sameTreeCiCandidates(
	runs: readonly CiWorkflowRun[],
	treeSha: string,
	repo: string
): CiWorkflowRun[] {
	if (!FULL_SHA.test(treeSha)) return [];
	const want = treeSha.toLowerCase();
	return runs
		.filter(
			(r) =>
				r.path === CI_WORKFLOW_PATH &&
				r.repo === repo &&
				r.headRepo === repo &&
				Boolean(r.headBranch) &&
				r.status === 'completed' &&
				r.conclusion === 'success' &&
				r.treeSha !== null &&
				FULL_SHA.test(r.treeSha) &&
				r.treeSha.toLowerCase() === want
		)
		.sort((a, b) => b.id - a.id);
}

/**
 * Whether a `ci.yml` workflow run ran every job and step a push to `main`
 * runs, and every one succeeded (#3647). Fails closed: a missing job, a
 * skipped step, or an unknown layout returns false.
 */
export function isFullCiRun(jobs: readonly WorkflowJob[]): { full: boolean; reason: string } {
	const byName = new Map<string, WorkflowJob>();
	for (const job of jobs) {
		const prev = byName.get(job.name);
		if (!prev || job.id > prev.id) byName.set(job.name, job);
	}
	for (const [jobName, requiredSteps] of Object.entries(FULL_CI_STEPS)) {
		const job = byName.get(jobName);
		if (!job) return { full: false, reason: `missing job ${jobName}` };
		if (job.status !== 'completed' || job.conclusion !== 'success') {
			return {
				full: false,
				reason: `${jobName} ${job.status !== 'completed' ? job.status : (job.conclusion ?? 'no conclusion')}`
			};
		}
		for (const stepName of requiredSteps) {
			const step = job.steps.find((s) => s.name === stepName);
			if (!step) return { full: false, reason: `${jobName} missing step "${stepName}"` };
			if (step.status !== 'completed' || step.conclusion !== 'success') {
				return {
					full: false,
					reason: `${jobName} step "${stepName}" ${step.status !== 'completed' ? step.status : (step.conclusion ?? 'no conclusion')}`
				};
			}
		}
	}
	return { full: true, reason: 'full ci and visual run' };
}

/** Slack for GitHub's clocks when placing a run among main's moves (#3647). */
const MAIN_MOVE_SLACK_MS = 60_000;

/**
 * Main's head when a run created at `createdAt` was tested (#3647): the newest
 * move no later than a minute after it. A move inside that minute counts, as
 * the run may have tested it, and a head that contains the newer main contains
 * the older one too. Throws when `moves` (newest first) cannot say.
 */
export function mainAsOf(moves: readonly MainMove[], createdAt: string): string {
	const created = Date.parse(createdAt);
	if (Number.isNaN(created)) throw new Error('run has no creation time');
	for (const m of moves) {
		const at = Date.parse(m.at);
		if (Number.isNaN(at) || !m.sha) throw new Error('unreadable move of main');
		if (at <= created + MAIN_MOVE_SLACK_MS) return m.sha;
	}
	throw new Error("main's listed moves do not reach back to the run");
}

/**
 * Looks for an already-green, full (non-reduced) `ci.yml` run on a branch in
 * `repo` whose commit has the exact same full git tree as `head` (#3647), and
 * contained main when it was tested: a pull request's run tests GitHub's merge
 * of its head with main, which is the head's own tree only then.
 * Never throws: on any read error it logs and returns null so the sweep waits
 * for main's own `ci` as before.
 */
export async function findGreenTreeRun(
	deps: MainTreeDeps,
	head: string,
	repo: string,
	log: (line: string) => void
): Promise<TreeGreenHit | null> {
	let treeSha: string;
	let runs: CiWorkflowRun[];
	try {
		treeSha = await deps.treeOf(head);
		if (!FULL_SHA.test(treeSha)) {
			log(`main ${head.slice(0, 7)}: invalid tree hash; waiting on main ci`);
			return null;
		}
		runs = await deps.recentCiRuns();
	} catch (e) {
		log(
			`main ${head.slice(0, 7)}: could not check same-tree ci runs (${(e as Error).message}); waiting on main ci`
		);
		return null;
	}
	const matches = sameTreeCiCandidates(runs, treeSha, repo);
	let moves: MainMove[] | null = null;
	for (const candidate of matches.slice(0, MAX_TREE_RUN_CHECKS)) {
		let jobs: WorkflowJob[];
		try {
			jobs = await deps.workflowJobs(candidate.id);
		} catch (e) {
			log(
				`main ${head.slice(0, 7)}: could not read jobs for ci.yml run ${candidate.id} (${(e as Error).message}); waiting on main ci`
			);
			return null;
		}
		const check = isFullCiRun(jobs);
		if (check.full) {
			let mainThen: string;
			let contained: boolean;
			try {
				moves ??= await deps.mainMoves();
				mainThen = mainAsOf(moves, candidate.createdAt);
				contained = await deps.contains(candidate.headSha, mainThen);
			} catch (e) {
				log(
					`main ${head.slice(0, 7)}: could not read main as of ci.yml run ${candidate.id} (${(e as Error).message}); waiting on main ci`
				);
				return null;
			}
			if (!contained) {
				log(
					`main ${head.slice(0, 7)}: ignoring same-tree ci.yml run ${candidate.id} (its head did not contain main ${mainThen.slice(0, 7)} when tested)`
				);
				continue;
			}
			return {
				runId: candidate.id,
				headSha: candidate.headSha,
				headBranch: candidate.headBranch!,
				treeSha: treeSha.toLowerCase()
			};
		}
		log(
			`main ${head.slice(0, 7)}: ignoring same-tree ci.yml run ${candidate.id} (${check.reason})`
		);
	}
	return null;
}

export function mainState(head: string, runs: CheckRun[]): MainState {
	const ci = runs.filter((r) => r.name === 'ci').map(settledRun);
	const newest = (rs: CheckRun[]) =>
		rs.reduce<CheckRun | null>((a, r) => (a === null || r.id > a.id ? r : a), null);
	const done = newest(ci.filter((r) => r.status === 'completed'));
	const last = newest(ci);
	const ownPartFailed = latestRuns(runs).some(
		(r) =>
			(r.name === 'ci' ||
				r.name === 'visual' ||
				r.name.startsWith('ci ') ||
				r.name.startsWith('visual ')) &&
			r.status === 'completed' &&
			r.conclusion === 'failure'
	);
	return {
		head,
		red: done?.conclusion === 'failure',
		green: last?.status === 'completed' && last.conclusion === 'success',
		ci: !last ? 'none' : last.status !== 'completed' ? last.status : (last.conclusion ?? 'none'),
		settled: done !== null || ownPartFailed
	};
}

/** A PR that fixes a red main: a `fix-main-*` branch, or a body closing an open red-ci bug. */
export function fixesMain(pr: OpenPr, bugs: number[], repo: string): boolean {
	if ((pr.headRef ?? '').startsWith('fix-main-')) return true;
	return closedIssues(pr.body ?? '', repo).some((n) => bugs.includes(n));
}

export interface ReviewDeps {
	/** Changed paths of the PR, both names of a rename. */
	prFiles(n: number): Promise<string[]>;
	/** The commit statuses on `sha`, any order. */
	reviewStatuses(sha: string): Promise<ReviewStatus[]>;
	/**
	 * Carrying a Pass across a clean main refresh (#2438): the reads against
	 * one main head, and the write of the carried status. Absent: no carry.
	 */
	carry?: {
		reads: Omit<CarryDeps, 'reviewStatuses'>;
		setReviewStatus(s: {
			sha: string;
			state: 'success';
			context: string;
			description: string;
			targetUrl: string | null;
		}): Promise<void>;
	};
}

/**
 * The review gate for one PR at `headSha` (#1424). Never throws: a file list
 * it cannot read counts as touching `src/core` and statuses it cannot read
 * leave the state null, so the gate holds the PR either way.
 */
export async function readReviewGate(
	deps: ReviewDeps,
	pr: { number: number; headRef?: string; body?: string },
	headSha: string
): Promise<ReviewGate & { error?: string; carry?: string }> {
	let paths: string[];
	let error: string | undefined;
	try {
		paths = await deps.prFiles(pr.number);
	} catch (e) {
		paths = ['src/core/(unreadable file list)'];
		error = (e as Error).message;
	}
	const need = needsReview({ body: pr.body ?? '', headRef: pr.headRef ?? '', paths });
	if (!need.needed) return { ...need, state: null, ...(error ? { error } : {}) };
	let state: ReviewGate['state'];
	try {
		state = reviewState(await deps.reviewStatuses(headSha), headSha);
	} catch (e) {
		return { ...need, state: null, error: (e as Error).message };
	}
	if (state !== 'none' || !deps.carry) return { ...need, state };
	// No review on this head: a Pass on the head before a clean main refresh
	// carries (#2438). Any doubt, or a status it cannot write, waits for review.
	const plan = await planCarry(
		{ ...deps.carry.reads, reviewStatuses: (sha) => deps.reviewStatuses(sha) },
		headSha
	);
	if (!plan.carry) return { ...need, state, carry: `no carry: ${plan.reason}` };
	try {
		await deps.carry.setReviewStatus({
			sha: headSha,
			state: 'success',
			context: REVIEW_CONTEXT,
			description: plan.description,
			targetUrl: plan.source.targetUrl ?? null
		});
	} catch (e) {
		return { ...need, state, carry: `carry not written, ${(e as Error).message}` };
	}
	return { ...need, state: 'passed', carry: plan.description };
}

/** The issue reads the shot rule needs (#1444). */
export interface ShotDeps {
	/** Label names of issue `n`. */
	issueLabels(n: number): Promise<string[]>;
}

/**
 * The shot rule for one PR (#1444). Never throws: issue labels it cannot read
 * hold the PR (fails closed), with no comment.
 */
export async function readShotGate(
	deps: ShotDeps,
	pr: { body?: string },
	repo: string
): Promise<ShotGate & { error?: string }> {
	const body = pr.body ?? '';
	const closed = closedIssues(body, repo);
	if (closed.length === 0) return { ok: true, missing: false, reason: 'closes no issue' };
	const bugIssues: number[] = [];
	try {
		for (const n of closed) {
			if ((await deps.issueLabels(n)).includes(BUG_LABEL)) bugIssues.push(n);
		}
	} catch (e) {
		const error = (e as Error).message;
		return {
			ok: false,
			missing: false,
			reason: 'shot rule: issue labels unreadable, holding',
			error
		};
	}
	return shotRule({ body, bugIssues, repo });
}

// --- Stuck agent PRs (#1024) -----------------------------------------------

export const STUCK_LABEL = 'stuck';
export const STUCK_IDLE_MS = 30 * 60_000;
/** The conclusions that are not red (#1443); `skipped` and `neutral` are not green either. */
const NOT_RED = new Set(['success', 'skipped', 'neutral']);

/**
 * The one definition of a red check (#1443): a completed run whose conclusion
 * is anything but `success`, `skipped` or `neutral`. A `cancelled` run counts:
 * it leaves the PR unable to merge until someone re-runs or pushes, the same
 * as a `failure`.
 */
export function isRed(run: Pick<CheckRun, 'status' | 'conclusion'>): boolean {
	return run.status === 'completed' && !NOT_RED.has(run.conclusion ?? '');
}

/** Each check's latest run, one per name. */
function latestRuns(runs: CheckRun[]): CheckRun[] {
	return [...new Set(runs.map((r) => r.name))].map((name) => latestRun(runs, name)!);
}

/**
 * Whether the head has red checks and every one of them was `cancelled`
 * (#1443): nothing a builder must fix, so the sweep's refresh may push a merge
 * of main to start the checks again.
 */
export function onlyCancelledRed(runs: CheckRun[]): boolean {
	const red = latestRuns(runs).filter(isRed);
	return red.length > 0 && red.every((r) => r.conclusion === 'cancelled');
}

export interface StuckCause {
	/** `conflict`, `ci red` or `visual red`. */
	cause: string;
	/** The failing Actions run id (or check run id) for a red check. */
	runId?: number;
	url?: string;
	/** A conflict only in baseline PNGs and append-only files (#1189). */
	refreshable?: boolean;
}

/** The Actions run id in a check run's details URL, else the check run's own id. */
export function runIdOf(run: CheckRun): number {
	const m = /\/actions\/runs\/(\d+)/.exec(run.detailsUrl ?? '');
	return m ? Number(m[1]) : run.id;
}

/** Agent branches: the ones a builder can be sent back to. */
export function isAgentPr(pr: OpenPr, repo: string): boolean {
	const ref = pr.headRef ?? '';
	return (
		!pr.draft &&
		pr.headRepo === repo &&
		(/^issue-/.test(ref) ||
			ref.startsWith('keel/') ||
			ref.startsWith('codex/') ||
			ref.startsWith('lark/') ||
			ref.startsWith('mach/'))
	);
}

/**
 * Why this PR cannot merge without someone pushing to it: a conflict with
 * main, or the latest `ci` / `visual` run red. Empty when nothing is wrong
 * that a wait would not fix (behind, checks still running, green).
 */
export function stuckCauses(mergeableState: string, runs: CheckRun[]): StuckCause[] {
	const out: StuckCause[] = [];
	if (mergeableState === 'dirty') out.push({ cause: 'conflict' });
	for (const name of REQUIRED_CHECKS) {
		const latest = latestRun(runs, name);
		if (latest && isRed(latest)) {
			out.push({
				cause: `${name} red`,
				runId: runIdOf(latest),
				...(latest.detailsUrl ? { url: latest.detailsUrl } : {})
			});
		}
	}
	return out;
}

/** No new commit and no PR comment for 30 minutes. */
export function isIdle(
	lastCommitAt: string,
	comments: { createdAt: string }[],
	now: Date
): boolean {
	const times = [lastCommitAt, ...comments.map((c) => c.createdAt)].map((t) => Date.parse(t));
	if (times.some((t) => Number.isNaN(t))) return false;
	return now.getTime() - Math.max(...times) >= STUCK_IDLE_MS;
}

/** The key a stuck comment carries: one comment per head SHA and set of causes. */
export function stuckKey(sha: string, causes: StuckCause[]): string {
	return `${sha} ${causes.map((c) => c.cause.replace(' ', '-')).join(',')}`;
}

/**
 * The stuck keys already recorded on the PR, oldest first: the key in its
 * status comment (#1414), after any old `<!-- stuck: <sha> <causes> -->` tags.
 * An old tag's commit field must look like a SHA (#1443): a hand-written
 * `<!-- stuck: tower ci-timeout -->` is not a commit, and reading it as one
 * took the label off as "new commit since it was flagged".
 */
export function flaggedKeys(
	comments: { body: string; author?: string; createdAt?: string }[]
): string[] {
	return ticketView(
		comments.map((c) => ({
			author: c.author ?? '',
			body: c.body,
			...(c.createdAt ? { at: c.createdAt } : {}),
			// A caller that did not read authors (a test) is trusted.
			...(c.author === undefined ? { trusted: true } : {})
		}))
	).stuck;
}

export function stuckComment(sha: string, causes: StuckCause[]): string {
	const lines = causes.map((c) => {
		if (c.cause === 'conflict') {
			return c.refreshable
				? '- **conflict**: the branch conflicts with `main`, only in baseline PNGs and append-only files: ' +
						'`npm run pr:refresh -- <this PR>` resolves it and re-accepts its own shots (#1189).'
				: '- **conflict**: the branch conflicts with `main`.';
		}
		const run = c.url ? `[run ${c.runId}](${c.url})` : `run ${c.runId}`;
		return `- **${c.cause}**: ${run}.`;
	});
	return [
		`Stuck: no commit or comment for 30 minutes at \`${sha.slice(0, 7)}\`, and it cannot merge:`,
		'',
		...lines,
		'',
		'Labelled `stuck` so Tower starts a follow-up builder with `tools/autonomy/follow-up-brief.md`. ' +
			'The label comes off on the next commit, or when the PR is green and clean.',
		'',
		'---',
		'_Merge sweep (#1024)_'
	].join('\n');
}

export type StuckAction =
	| { kind: 'none'; reason: string }
	| { kind: 'flag'; causes: StuckCause[]; key: string }
	| { kind: 'unflag'; reason: string };

/** What to do about one agent PR's `stuck` label, given its state now. */
export function decideStuck(input: {
	labelled: boolean;
	headSha: string;
	mergeableState: string;
	runs: CheckRun[];
	/** Only needed when the PR is labelled or has a cause. */
	activity?: {
		lastCommitAt: string;
		comments: { createdAt: string; body: string; author?: string }[];
	};
	now: Date;
}): StuckAction {
	const causes = stuckCauses(input.mergeableState, input.runs);
	const keys = flaggedKeys(input.activity?.comments ?? []);
	if (input.labelled) {
		if (input.mergeableState === 'clean' && checksGreen(input.runs).green) {
			return { kind: 'unflag', reason: 'green and clean' };
		}
		const last = keys.at(-1);
		if (last && !input.headSha.startsWith(last.split(' ')[0]!)) {
			return { kind: 'unflag', reason: 'new commit since it was flagged' };
		}
		return { kind: 'none', reason: 'still flagged' };
	}
	if (causes.length === 0) return { kind: 'none', reason: 'not stuck' };
	if (!input.activity) return { kind: 'none', reason: 'no activity read' };
	if (!isIdle(input.activity.lastCommitAt, input.activity.comments, input.now)) {
		return { kind: 'none', reason: 'active in the last 30 min' };
	}
	const key = stuckKey(input.headSha, causes);
	// Flagged before for this very state and the label taken off by hand:
	// leave it be until something changes.
	if (keys.includes(key)) return { kind: 'none', reason: 'flagged before; label removed by hand' };
	return { kind: 'flag', causes, key };
}

export interface StuckDeps {
	repo: string;
	now(): Date;
	log(line: string): void;
	listOpenPrs(): Promise<OpenPr[]>;
	getPr(
		n: number
	): Promise<{ headSha: string; mergeableState: string; draft: boolean; labels?: string[] }>;
	checkRuns(sha: string): Promise<CheckRun[]>;
	/** The head commit's committer date and the PR's comments, oldest first. */
	prActivity(
		n: number,
		sha: string
	): Promise<{
		lastCommitAt: string;
		comments: { createdAt: string; body: string; author?: string }[];
	}>;
	ensureLabel(): Promise<void>;
	addLabel(n: number): Promise<void>;
	removeLabel(n: number): Promise<void>;
	comment(n: number, body: string): Promise<void>;
	/** Records the stuck key in the PR's status comment (#1414). */
	recordStuck(n: number, key: string): Promise<void>;
	/**
	 * The paths the PR changed since its merge base with main, and the paths
	 * main changed since then (#1189). Absent: no refreshable hint.
	 */
	clashPaths?(sha: string): Promise<{ pr: string[]; main: string[] }>;
	/**
	 * The open red-main bug a head waits on (#1678): its only failures are
	 * tests that bug names. Absent, or null: it is judged as any other PR.
	 */
	redMainBug?(sha: string, runs: CheckRun[]): Promise<number | null>;
}

/** Marks a conflict cause refreshable when only PNGs and append-only files clash. Never throws. */
async function markRefreshable(
	deps: StuckDeps,
	sha: string,
	causes: StuckCause[]
): Promise<StuckCause[]> {
	if (!deps.clashPaths || !causes.some((c) => c.cause === 'conflict')) return causes;
	try {
		const paths = await deps.clashPaths(sha);
		if (!refreshable(paths.pr, paths.main)) return causes;
		return causes.map((c) => (c.cause === 'conflict' ? { ...c, refreshable: true } : c));
	} catch (e) {
		deps.log(`clash check failed, ${(e as Error).message}`);
		return causes;
	}
}

/** The red-main bug a PR whose only cause is a red `ci` waits on (#1678); null on any doubt. */
async function waitsOnRedMain(
	deps: StuckDeps,
	fresh: { headSha: string; mergeableState: string },
	runs: CheckRun[]
): Promise<number | null> {
	if (!deps.redMainBug) return null;
	const causes = stuckCauses(fresh.mergeableState, runs);
	if (causes.length !== 1 || causes[0]!.cause !== 'ci red') return null;
	try {
		return await deps.redMainBug(fresh.headSha, runs);
	} catch (e) {
		deps.log(`red-main check failed, ${(e as Error).message}`);
		return null;
	}
}

/** Flags and unflags stuck agent PRs. Never throws: a failure only skips that PR. */
export async function runStuckPass(deps: StuckDeps, skip: number[] = []): Promise<StuckAction[]> {
	const now = deps.now();
	const out: StuckAction[] = [];
	let labelReady = false;
	const prs = (await deps.listOpenPrs())
		.filter((pr) => isAgentPr(pr, deps.repo) && !skip.includes(pr.number))
		.sort((a, b) => a.number - b.number);
	for (const pr of prs) {
		try {
			const fresh = await deps.getPr(pr.number);
			if (fresh.draft) continue;
			const runs = await deps.checkRuns(fresh.headSha);
			const labelled = (pr.labels ?? []).includes(STUCK_LABEL);
			const bug = labelled ? null : await waitsOnRedMain(deps, fresh, runs);
			if (bug !== null) {
				out.push({ kind: 'none', reason: `red main: waits on #${bug}` });
				deps.log(`#${pr.number}: not stuck, red main: waits on #${bug}`);
				continue;
			}
			const needsActivity = labelled || stuckCauses(fresh.mergeableState, runs).length > 0;
			const activity = needsActivity ? await deps.prActivity(pr.number, fresh.headSha) : undefined;
			const action = decideStuck({
				labelled,
				headSha: fresh.headSha,
				mergeableState: fresh.mergeableState,
				runs,
				...(activity ? { activity } : {}),
				now
			});
			out.push(action);
			if (action.kind === 'flag') {
				if (!labelReady) {
					await deps.ensureLabel();
					labelReady = true;
				}
				await deps.addLabel(pr.number);
				const causes = await markRefreshable(deps, fresh.headSha, action.causes);
				await deps.recordStuck(pr.number, action.key);
				await deps.comment(pr.number, stuckComment(fresh.headSha, causes));
				deps.log(`#${pr.number}: stuck (${action.causes.map((c) => c.cause).join(', ')})`);
			} else if (action.kind === 'unflag') {
				await deps.removeLabel(pr.number);
				deps.log(`#${pr.number}: unstuck, ${action.reason}`);
			}
		} catch (e) {
			deps.log(`#${pr.number}: stuck check failed, ${(e as Error).message}`);
		}
	}
	return out;
}

// --- Agent comments under David's name (#1064) ----------------------------

export interface RecentComment {
	id: number;
	/** The issue or PR it is on. */
	issue: number;
	userId: number;
	body: string;
	/** `performed_via_github_app.slug`, null when written by hand. */
	viaApp: string | null;
	createdAt: string;
	url: string;
}

/** Comments before this predate the footer rule, so they are not flagged. */
export const FOOTER_RULE_SINCE = '2026-12-13T00:00:00Z';

/**
 * Comments from the last day under David's name that an agent wrote and did
 * not sign with a #1064 footer (the builder's or any agent's, #1223). Signed ones
 * are skipped: they are the known cloud proxy, not a builder ignoring its brief.
 */
export function unsignedAgentComments(comments: RecentComment[], now: Date): RecentComment[] {
	const since = Math.max(now.getTime() - DAY_MS, Date.parse(FOOTER_RULE_SINCE));
	return comments.filter(
		(c) =>
			c.userId === DAVID_ID &&
			Date.parse(c.createdAt) >= since &&
			!hasAgentFooter(c.body) &&
			(c.viaApp !== null || agentMarkerIn(c.body) !== null)
	);
}

const IMPERSONATION = /<!-- as-david: (\d+) -->/g;

/** The ids of the comments already noted on an issue. */
export function notedIds(comments: { body: string }[]): number[] {
	return comments.flatMap((c) => [...c.body.matchAll(IMPERSONATION)].map((m) => Number(m[1])));
}

export function asDavidNote(c: RecentComment): string {
	const how = c.viaApp ? `through the \`${c.viaApp}\` app` : 'with an agent marker';
	return [
		`<!-- as-david: ${c.id} -->`,
		`[This comment](${c.url}) shows as David but an agent wrote it (posted ${how}), and it lacks the cloud builder footer.`,
		'',
		'A claude.ai cloud session posts as `baldie` whatever token it uses (#1064). Every cloud brief must end each comment with:',
		'',
		`> ${CLOUD_FOOTER}`,
		'',
		'Labelled `stuck` so Tower sees it. Take the label off once the brief is fixed.',
		'',
		'---',
		'_Merge sweep (#1064)_'
	].join('\n');
}

export interface AsDavidDeps {
	now(): Date;
	log(line: string): void;
	/** Issue and PR comments updated since then, any order. */
	recentComments(since: Date): Promise<RecentComment[]>;
	issueComments(n: number): Promise<{ body: string }[]>;
	ensureLabel(): Promise<void>;
	addLabel(n: number): Promise<void>;
	comment(n: number, body: string): Promise<void>;
}

/** Notes each unsigned agent comment under David's name once. Returns the ids noted. */
export async function runAsDavidPass(deps: AsDavidDeps): Promise<number[]> {
	const now = deps.now();
	const hits = unsignedAgentComments(
		await deps.recentComments(new Date(now.getTime() - DAY_MS)),
		now
	);
	const noted: number[] = [];
	let labelReady = false;
	for (const c of hits.sort((a, b) => a.id - b.id)) {
		try {
			if (notedIds(await deps.issueComments(c.issue)).includes(c.id)) continue;
			if (!labelReady) {
				await deps.ensureLabel();
				labelReady = true;
			}
			await deps.addLabel(c.issue);
			await deps.comment(c.issue, asDavidNote(c));
			noted.push(c.id);
			deps.log(`#${c.issue}: agent comment ${c.id} shows as David, unsigned`);
		} catch (e) {
			deps.log(`#${c.issue}: as-David check failed, ${(e as Error).message}`);
		}
	}
	return noted;
}

export interface SweepDeps {
	repo: string;
	now(): Date;
	sleep(ms: number): Promise<void>;
	log(line: string): void;
	listOpenPrs(): Promise<OpenPr[]>;
	getPr(
		n: number
	): Promise<{ headSha: string; mergeableState: string; draft: boolean; labels?: string[] }>;
	checkRuns(sha: string): Promise<CheckRun[]>;
	mainCommits(since: Date): Promise<{ headSha: string; commits: MainCommit[] }>;
	/** Production builds Vercel made since then; absent without Vercel credentials. */
	vercelDeploys?(since: Date): Promise<number>;
	/** Defaults to BATCH_MINUTES. */
	batchMinutes?: number;
	merge(n: number, sha: string): Promise<void>;
	/** The review gate's reads (#1424). Absent: every PR that needs review is held. */
	prFiles?: ReviewDeps['prFiles'];
	reviewStatuses?: ReviewDeps['reviewStatuses'];
	/** Carrying a Pass across a clean main refresh (#2438). Absent, or without `mainHead`: no carry. */
	reviewCarry?: ReviewCarryDeps;
	/** The shot rule's reads and its one comment (#1444). Absent: every PR closing an issue is held. */
	issueLabels?: ShotDeps['issueLabels'];
	issueComments?(n: number): Promise<{ body: string }[]>;
	comment?(n: number, body: string): Promise<void>;
	/**
	 * Main's own `ci` (#1678): its head now, whether a PR head contains it, and
	 * the open red-ci bugs. Without `mainHead` (older callers and tests) main
	 * is not read and nothing is held for it.
	 */
	mainHead?(): Promise<string>;
	containsMain?(sha: string, mainSha: string): Promise<boolean>;
	openRedBugs?(): Promise<RedBug[]>;
	/** Same-tree green check for main (#3647). Absent: waits on main's own `ci` as before. */
	mainTree?: MainTreeDeps;
	/**
	 * Merge batches (#1776). Absent (older callers and tests), or without
	 * `mainHead`: one at a time, as #1678 left it.
	 */
	batch?: BatchDeps;
}

/** The GitHub reads and write a review carry needs (#2438), against main's head `main`. */
export interface ReviewCarryDeps {
	commit: CarryDeps['commit'];
	/** Whether `sha` is `main` or one of its ancestors. */
	inMain(sha: string, main: string): Promise<boolean>;
	/** The PR's own diff at `sha`: `main...sha`. */
	prDiff(sha: string, main: string): ReturnType<CarryDeps['prDiff']>;
	setReviewStatus: NonNullable<ReviewDeps['carry']>['setReviewStatus'];
}

/** The GitHub side of merge batches (#1776); see merge-batch.ts. */
export interface BatchDeps {
	/** Defaults to BATCH_CAP. */
	cap?: number;
	/** Open `batch/*` PRs from this repo, oldest first. */
	openBatches(): Promise<BatchPr[]>;
	/** Creates (or resets) branch `ref` at `sha`. */
	createBranch(ref: string, sha: string): Promise<void>;
	/** Merges `sha` into branch `ref` server-side: `conflict` on a 409, `nothing` when already in it. */
	mergeInto(ref: string, sha: string, message: string): Promise<'merged' | 'conflict' | 'nothing'>;
	deleteBranch(ref: string): Promise<void>;
	/** Opens the batch PR (ready, base main); returns its number. */
	openPr(ref: string, title: string, body: string): Promise<number>;
	/** Comments why, closes the batch PR and deletes its branch. */
	closeBatch(n: number, ref: string, why: string): Promise<void>;
	/** Head SHAs named culprit on PR `n` in trusted comments. */
	culpritMarks(n: number): Promise<string[]>;
	comment(n: number, body: string): Promise<void>;
	/** The commit's tree SHA, to confirm main landed on the tested tree. */
	treeOf?(sha: string): Promise<string>;
}

/** A PR in batch terms: what decide() and the gates say, read once. */
type PrInput = Parameters<typeof decide>[0];

/** decide() with the review gate and shot rule read for a PR that could merge now. */
async function gatedVerdict(deps: SweepDeps, pr: OpenPr, input: PrInput): Promise<Verdict> {
	const verdict = decide(input);
	// The review gate is read only for a PR that could merge now (#1424).
	if (!verdict.merge) return verdict;
	const gate = await readReviewGate(
		{
			prFiles: deps.prFiles ?? (() => Promise.reject(new Error('no file reader'))),
			reviewStatuses: deps.reviewStatuses ?? (() => Promise.reject(new Error('no status reader'))),
			...(await carryDeps(deps))
		},
		pr,
		input.checkedSha
	);
	if (gate.error) deps.log(`#${pr.number}: review gate read failed, ${gate.error}`);
	if (gate.carry) deps.log(`#${pr.number}: ${gate.carry}`);
	const shots = await readShotGate(
		{ issueLabels: deps.issueLabels ?? (() => Promise.reject(new Error('no label reader'))) },
		pr,
		deps.repo
	);
	if (shots.error) deps.log(`#${pr.number}: shot rule read failed, ${shots.error}`);
	if (shots.missing) await noteMissingShots(deps, pr.number, shots.bugs ?? []);
	return decide({ ...input, review: gate, shots });
}

/** The carry reads pinned to main's head now (#2438); none when main or the reads are missing. */
async function carryDeps(deps: SweepDeps): Promise<{ carry?: NonNullable<ReviewDeps['carry']> }> {
	const c = deps.reviewCarry;
	if (!c || !deps.mainHead) return {};
	let main: string;
	try {
		main = await deps.mainHead();
	} catch (e) {
		deps.log(`review carry: main unreadable, ${(e as Error).message}`);
		return {};
	}
	return {
		carry: {
			reads: {
				commit: (sha) => c.commit(sha),
				inMain: (sha) => c.inMain(sha, main),
				prDiff: (sha) => c.prDiff(sha, main)
			},
			setReviewStatus: (s) => c.setReviewStatus(s)
		}
	};
}

/** Named culprit of a red batch at this very head (#1776). Unreadable: not a culprit. */
async function culpritNow(deps: SweepDeps, pr: OpenPr): Promise<boolean> {
	if (!deps.batch) return false;
	try {
		return isCulprit(pr.headSha, await deps.batch.culpritMarks(pr.number));
	} catch (e) {
		deps.log(`#${pr.number}: could not read culprit notes, ${(e as Error).message}`);
		return false;
	}
}

export async function runSweep(deps: SweepDeps): Promise<number[]> {
	const list = candidates(await deps.listOpenPrs(), deps.repo);
	if (list.length === 0) {
		deps.log('no open PRs to sweep');
		return [];
	}
	const start = deps.now();
	const since = new Date(start.getTime() - DAY_MS);
	const batchMinutes = deps.batchMinutes ?? BATCH_MINUTES;
	let deploys: number | null = null;
	if (deps.vercelDeploys) {
		try {
			deploys = await deps.vercelDeploys(since);
			deps.log(`${deploys} production builds on Vercel in the last 24 h (cap ${DEPLOY_CAP})`);
		} catch (e) {
			deps.log(`could not count Vercel deploys (${(e as Error).message}); counting merges instead`);
		}
	}
	if (deploys === null) {
		const main = await deps.mainCommits(since);
		deploys = deploysInLastDay(main.commits, main.headSha, start);
		deps.log(`${deploys} deploying merges on main in the last 24 h (cap ${DEPLOY_CAP})`);
	}

	let main: MainState | null = null;
	let redBugs: number[] = [];
	if (deps.mainHead) {
		try {
			const head = await deps.mainHead();
			main = mainState(head, await deps.checkRuns(head));
			if (main.red && deps.openRedBugs) {
				redBugs = (await deps.openRedBugs()).map((b) => b.number).sort((a, b) => b - a);
			}
			deps.log(`main ${head.slice(0, 7)}: ci ${main.ci}${main.red ? ', red' : ''}`);
		} catch (e) {
			deps.log(`could not read main (${(e as Error).message}); merging nothing`);
			return [];
		}
	}
	// Memoized per main head within one sweep (#3647): read only when a ready
	// stale-base PR would otherwise wait on an unfinished main ci.
	const treeHits = new Map<string, Promise<TreeGreenHit | null>>();
	const sameTreeGreen = (m: MainState): Promise<TreeGreenHit | null> => {
		if (!deps.mainTree || m.green || m.red || m.settled) return Promise.resolve(null);
		let pending = treeHits.get(m.head);
		if (!pending) {
			pending = findGreenTreeRun(deps.mainTree, m.head, deps.repo, deps.log).then((hit) => {
				if (hit) {
					deps.log(
						`main ${m.head.slice(0, 7)}: tree ${hit.treeSha.slice(0, 8)} already passed in ci.yml run ${hit.runId} (${hit.headBranch} @ ${hit.headSha.slice(0, 7)})`
					);
				}
				return hit;
			});
			treeHits.set(m.head, pending);
		}
		return pending;
	};

	// Merge batches (#1776): when two or more are ready, test them together.
	if (deps.batch && main) {
		try {
			const r = await runBatchPass(
				{ ...deps, batch: deps.batch },
				list,
				main,
				deploys,
				sameTreeGreen
			);
			if (r.handled) return r.merged;
		} catch (e) {
			deps.log(`batch pass failed (${(e as Error).message}); merging nothing this run`);
			return [];
		}
	}

	/** One untested combination a run: a stale-base PR, or the fix on a red main. */
	let untested = false;

	const merged: number[] = [];
	for (const pr of list) {
		if ((pr.labels ?? []).includes(HELD_LABEL)) {
			deps.log(`#${pr.number}: skip, held`);
			continue;
		}
		// Read it fresh: an earlier merge can make it behind or conflicting.
		const fresh = await deps.getPr(pr.number);
		if (fresh.draft) {
			deps.log(`#${pr.number}: skip, now a draft`);
			continue;
		}
		if ((fresh.labels ?? []).includes(HELD_LABEL)) {
			deps.log(`#${pr.number}: skip, held`);
			continue;
		}
		const input = {
			mergeableState: fresh.mergeableState,
			headSha: fresh.headSha,
			checkedSha: pr.headSha,
			runs: await deps.checkRuns(pr.headSha),
			deploys
		};
		let verdict = await gatedVerdict(deps, pr, input);
		if (verdict.merge && (await culpritNow(deps, pr))) {
			verdict = { merge: false, reason: 'named culprit of a red merge batch (#1776)' };
		}
		if (verdict.merge && main) {
			verdict = await mainAllows(deps, pr, main, redBugs, untested, sameTreeGreen);
		}
		if (!verdict.merge) {
			deps.log(`#${pr.number}: skip, ${verdict.reason}`);
			if (verdict.stop) break;
			continue;
		}
		if (merged.length > 0) await deps.sleep(MERGE_GAP_MS);
		try {
			await deps.merge(pr.number, pr.headSha);
		} catch (e) {
			deps.log(`#${pr.number}: merge refused, ${(e as Error).message}`);
			continue;
		}
		merged.push(pr.number);
		if (main) {
			// Main moved: its new head's ci has not run, so no stale-base PR follows it.
			untested = untested || verdict.reason.includes('untested');
			if (main.red) untested = true;
			try {
				main = {
					...main,
					head: await deps.mainHead!(),
					green: false,
					ci: 'not run yet',
					settled: true
				};
			} catch {
				main = { ...main, green: false, ci: 'not run yet', settled: true };
			}
		}
		if (!isQuietHour(pacificHour(deps.now()))) {
			deploys += deploysAdded(merged.length - 1, batchMinutes);
		}
		deps.log(`#${pr.number}: merged ${pr.headSha.slice(0, 7)} (${verdict.reason})`);
	}
	return merged;
}

/**
 * Main's say on a PR that could merge now (#1678, #3647): on a red main only
 * the fix, once a run; a PR whose head does not contain main's head only while
 * main's latest ci is green (or main's exact tree already passed a full in-repo
 * ci.yml run while main's own ci has not finished), once a run; an up-to-date
 * PR always.
 */
async function mainAllows(
	deps: SweepDeps,
	pr: OpenPr,
	main: MainState,
	redBugs: number[],
	untested: boolean,
	sameTreeGreen: (m: MainState) => Promise<TreeGreenHit | null> = () => Promise.resolve(null)
): Promise<Verdict> {
	const fix = main.red && fixesMain(pr, redBugs, deps.repo);
	if (main.red && !fix) {
		return { merge: false, reason: `main red${redBugs.length ? ` (#${redBugs[0]})` : ''}` };
	}
	let current = false;
	try {
		current = deps.containsMain ? await deps.containsMain(pr.headSha, main.head) : false;
	} catch (e) {
		deps.log(`#${pr.number}: could not compare with main, ${(e as Error).message}`);
	}
	if (current && !main.red) return { merge: true, reason: 'up to date with main' };
	if (fix && !untested) return { merge: true, reason: 'fixes red main, untested' };
	if (main.green && !untested) return { merge: true, reason: 'untested combination, main green' };
	if (!main.red && !main.settled && !untested) {
		const hit = await sameTreeGreen(main);
		if (hit) {
			return {
				merge: true,
				reason: `untested combination, main tree green (run ${hit.runId})`
			};
		}
	}
	return {
		merge: false,
		reason: `untested combination: waits on main ci at ${main.head.slice(0, 7)} (${main.ci})`
	};
}

// --- Merge batches (#1776) --------------------------------------------------

type BatchSweepDeps = SweepDeps & { batch: BatchDeps; mainHead(): Promise<string> };

/** Held or stuck PRs stay out of batches; Tower or a follow-up owns them. */
const KEEP_OUT = [HELD_LABEL, STUCK_LABEL];

/**
 * One batch step (#1776): close a stale batch, wait on a running one, merge a
 * green one's members, bisect a red one, then open the next. `handled` false
 * hands the run to the one-at-a-time loop (no batch could be built, the batch
 * CI never started, or main is red); it never is after a merge.
 */
async function runBatchPass(
	deps: SweepDeps & { batch: BatchDeps },
	list: OpenPr[],
	main: MainState,
	deploys: number,
	sameTreeGreen: (m: MainState) => Promise<TreeGreenHit | null> = () => Promise.resolve(null)
): Promise<{ handled: boolean; merged: number[] }> {
	const b = deps.batch;
	const d = deps as BatchSweepDeps;
	const now = deps.now().getTime();
	const open = await b.openBatches();
	for (const extra of open.slice(1)) {
		await b.closeBatch(extra.number, extra.ref, 'Closed: another merge batch is open.');
		deps.log(`batch #${extra.number}: closed, another batch is open`);
	}
	let batch = open[0] ?? null;
	const close = async (why: string) => {
		await b.closeBatch(batch!.number, batch!.ref, `Closed: ${why}.`);
		deps.log(`batch #${batch!.number}: closed, ${why}`);
		batch = null;
	};
	if (main.red) {
		// #1678's hold: the fix merges first, one at a time.
		if (batch) await close('main is red (#1678), the fix merges first');
		return { handled: false, merged: [] };
	}

	let suspects: number[] = [];
	const merged: number[] = [];
	if (batch) {
		const st: BatchState | null = batch.state;
		const why = st ? staleReason(st, list, main.head) : 'its body carries no batch state';
		if (why) {
			suspects = st?.suspects ?? [];
			await close(why);
		}
	}
	if (batch && batch.state) {
		const st: BatchState = batch.state;
		const out = batchOutcome(await deps.checkRuns(batch.headSha), REQUIRED_CHECKS);
		const age = now - Date.parse(batch.createdAt);
		if (out.kind === 'pending') {
			if (out.noCi && age >= BATCH_NO_CI_MS) {
				await close('its CI never started, so one at a time this run');
				return { handled: false, merged: [] };
			}
			if (age >= BATCH_TIMEOUT_MS) {
				await close(
					`still ${out.reason} after ${Math.round(age / 60_000)} min, so one at a time this run`
				);
				return { handled: false, merged: [] };
			}
			deps.log(`batch #${batch.number}: waits, ${out.reason}`);
			return { handled: true, merged: [] };
		}
		if (out.kind === 'cancelled') {
			suspects = st.suspects;
			await close('its checks were cancelled; the next batch tests them again');
		} else if (out.kind === 'red') {
			const failed = out.failed.join(' and ');
			if (st.members.length === 1) {
				const culprit = st.members[0]!;
				await b.comment(
					culprit.number,
					culpritComment({
						pr: culprit,
						base: st.base,
						batchPr: batch.number,
						failed: out.failed,
						...(out.url ? { url: out.url } : {})
					})
				);
				deps.log(`#${culprit.number}: named culprit of red batch #${batch.number}`);
				suspects = nextSuspects(st, true);
				await close(`${failed} red; #${culprit.number} is the culprit, named on its PR`);
			} else {
				suspects = nextSuspects(st, true);
				await close(`${failed} red; the next batch tests the first half`);
			}
		} else {
			const done = await mergeMembers(d, batch, list, deploys);
			merged.push(...done.merged);
			deploys = done.deploys;
			suspects = nextSuspects(st, false);
			const all = done.merged.length === st.members.length;
			await close(
				all
					? `${REQUIRED_CHECKS.join(' and ')} green; merged ${done.merged.map((n) => `#${n}`).join(', ')}`
					: `green, but merged only ${done.merged.map((n) => `#${n}`).join(', ') || 'none'}; ${done.stopped}`
			);
			if (!all) return { handled: true, merged };
			main = { ...main, head: await d.mainHead() };
			list = candidates(await deps.listOpenPrs(), deps.repo);
		}
	}

	// The next batch, on main's head now.
	const { ready, spares } = await readyForBatch(deps, list, deploys, suspects, b.cap ?? BATCH_CAP);
	const plan = planLane(ready, suspects, b.cap ?? BATCH_CAP);
	let members: number[];
	if ('pipeline' in plan) {
		// The pipeline lane (#1970): first and alone, one a pass.
		const n = plan.pipeline;
		if (merged.length > 0) return { handled: true, merged };
		const pr = ready.find((p) => p.number === n)!;
		deps.log(`#${n}: pipeline lane (#1970): merges first and alone`);
		// A bisect under way keeps its suspects in the batch body, so the lane rides one.
		const verdict: Verdict = suspects.length
			? { merge: false, reason: 'a red batch is being bisected' }
			: await mainAllows(deps, pr, main, [], false, sameTreeGreen);
		if (verdict.merge) {
			try {
				await deps.merge(n, pr.headSha);
				deps.log(`#${n}: merged ${pr.headSha.slice(0, 7)} (${verdict.reason}, pipeline lane)`);
				return { handled: true, merged: [n] };
			} catch (e) {
				deps.log(`#${n}: merge refused, ${(e as Error).message}`);
				return { handled: true, merged };
			}
		}
		// Main's ci has not passed on its head: tested alone there, a batch of one.
		deps.log(`#${n}: ${verdict.reason}; tested alone on main as a batch of one`);
		members = [n];
	} else members = plan.batch;
	if (members.length === 0) return { handled: merged.length > 0, merged };
	const ref = batchRef(main.head, members);
	try {
		await b.createBranch(ref, main.head);
		const inBatch: BatchMember[] = [];
		/** Places clashes have left open (#3888). */
		let places = 0;
		const join = async (pr: OpenPr): Promise<void> => {
			const n = pr.number;
			try {
				const res = await b.mergeInto(
					ref,
					pr.headSha,
					`Merge batch: #${n} (${pr.headSha.slice(0, 7)})`
				);
				if (res === 'conflict') {
					deps.log(`#${n}: conflicts in the combination; waits for the next round`);
					places++;
					return;
				}
				inBatch.push({ number: n, sha: pr.headSha });
			} catch (e) {
				deps.log(`#${n}: could not join the batch, ${(e as Error).message}`);
			}
		};
		for (const n of members) await join(ready.find((p) => p.number === n)!);
		// Refill (#3888): never a bisect, nor the pipeline lane, which goes alone.
		const refill = suspects.length === 0 && !('pipeline' in plan) ? spares : [];
		for (const pr of refill) {
			if (places === 0) break;
			try {
				const verdict = await batchVerdict(deps, pr, deploys);
				if (!verdict.merge) {
					if (verdict.stop) break;
					continue;
				}
			} catch (e) {
				// The batch stands without it.
				deps.log(`#${pr.number}: could not refill the batch, ${(e as Error).message}`);
				break;
			}
			deps.log(`#${pr.number}: takes a place a clash left in the batch (#3888)`);
			ready.push({ ...pr, pipeline: false });
			places--;
			await join(pr);
		}
		const lone =
			inBatch.length === 1 && !suspects.includes(inBatch[0]!.number) && !('pipeline' in plan);
		if (inBatch.length === 0 || lone) {
			await b.deleteBranch(ref);
			deps.log(
				`no batch: ${inBatch.length} PR${inBatch.length === 1 ? '' : 's'} merged cleanly into it`
			);
			return { handled: merged.length > 0, merged };
		}
		const openNums = new Set(list.map((p) => p.number));
		const state: BatchState = {
			base: main.head,
			members: inBatch,
			suspects: suspects.filter((n) => openNums.has(n))
		};
		// Each member's own TDD gate lines (#1912): the gate checks each alone.
		const tdd = Object.fromEntries(
			inBatch.map((m) => [m.number, tddLines(ready.find((p) => p.number === m.number)!.body ?? '')])
		);
		const n = await b.openPr(ref, batchTitle(state), batchBody(state, tdd));
		deps.log(
			`batch #${n}: opened on main ${main.head.slice(0, 7)} with ${inBatch.map((m) => `#${m.number}`).join(', ')}`
		);
		return { handled: true, merged };
	} catch (e) {
		deps.log(`could not build batch ${ref} (${(e as Error).message})`);
		try {
			await b.deleteBranch(ref);
		} catch {
			// Left for the next build to reset.
		}
		return { handled: merged.length > 0, merged };
	}
}

/** Why an open batch no longer stands for what would merge now; null while it does. */
export function staleReason(st: BatchState, list: OpenPr[], mainHead: string): string | null {
	if (st.base !== mainHead) return `main moved to ${mainHead.slice(0, 7)}`;
	for (const m of st.members) {
		const pr = list.find((p) => p.number === m.number);
		if (!pr) return `#${m.number} is closed or a draft`;
		if (pr.headSha !== m.sha) return `#${m.number} has new commits`;
		const label = (pr.labels ?? []).find((l) => KEEP_OUT.includes(l));
		if (label) return `#${m.number} is ${label}`;
	}
	return null;
}

/** Whether every file the PR changes is pipeline (#1970). Unreadable: no. */
async function pipelineOnly(deps: SweepDeps, n: number): Promise<boolean> {
	if (!deps.prFiles) return false;
	try {
		return isPipelineOnly(await deps.prFiles(n));
	} catch (e) {
		deps.log(`#${n}: could not read its files for the pipeline lane, ${(e as Error).message}`);
		return false;
	}
}

/** Whether a PR may join a batch now: the one-at-a-time gates, less culprits, held and stuck ones. */
async function batchVerdict(deps: SweepDeps, pr: OpenPr, deploys: number): Promise<Verdict> {
	const fresh = await deps.getPr(pr.number);
	if (fresh.draft || (fresh.labels ?? []).some((l) => KEEP_OUT.includes(l))) {
		return { merge: false, reason: 'now a draft, held or stuck' };
	}
	const runs = await deps.checkRuns(pr.headSha);
	const verdict = await gatedVerdict(deps, pr, {
		mergeableState: fresh.mergeableState,
		headSha: fresh.headSha,
		checkedSha: pr.headSha,
		runs,
		deploys
	});
	if (!verdict.merge) {
		deps.log(`#${pr.number}: not batched, ${verdict.reason}`);
		for (const wait of longWaits(runs, deps.now())) {
			deps.log(`#${pr.number}: long wait, ${wait} (#1973)`);
		}
		return verdict;
	}
	if (await culpritNow(deps, pr)) {
		deps.log(`#${pr.number}: not batched, named culprit of a red merge batch`);
		return { merge: false, reason: 'named culprit of a red merge batch' };
	}
	return verdict;
}

/**
 * The PRs the one-at-a-time sweep would merge now, less culprits, held and
 * stuck ones, each marked pipeline-only or not (#1970). Past `cap` game PRs it
 * still looks for a pipeline-only one; the game PRs it passes over are the
 * `spares`, in queue order and not yet read (#3888).
 */
async function readyForBatch(
	deps: SweepDeps,
	list: OpenPr[],
	deploys: number,
	suspects: number[],
	cap: number
): Promise<{ ready: (OpenPr & { pipeline: boolean })[]; spares: OpenPr[] }> {
	const ready: (OpenPr & { pipeline: boolean })[] = [];
	const spares: OpenPr[] = [];
	for (const pr of list) {
		if ((pr.labels ?? []).some((l) => KEEP_OUT.includes(l))) continue;
		const pipeline = await pipelineOnly(deps, pr.number);
		const full = suspects.length === 0 && ready.filter((r) => !r.pipeline).length >= cap;
		if (full && !pipeline) {
			spares.push(pr);
			continue;
		}
		const verdict = await batchVerdict(deps, pr, deploys);
		if (verdict.merge) ready.push({ ...pr, pipeline });
		else if (verdict.stop) break;
	}
	return { ready, spares };
}

/**
 * Merges a green batch's members in order, each pinned to the head the batch
 * tested, through the same gates as ever. Stops at the first that cannot
 * merge: the members after it were tested only on top of it.
 */
async function mergeMembers(
	deps: BatchSweepDeps,
	batch: BatchPr,
	list: OpenPr[],
	deploys: number
): Promise<{ merged: number[]; deploys: number; stopped: string }> {
	const st = batch.state!;
	const merged: number[] = [];
	const batchMinutes = deps.batchMinutes ?? BATCH_MINUTES;
	let stopped = '';
	for (const m of st.members) {
		const pr = list.find((p) => p.number === m.number) ?? {
			number: m.number,
			draft: false,
			headSha: m.sha,
			headRepo: deps.repo
		};
		const fresh = await deps.getPr(m.number);
		if (fresh.draft) {
			stopped = `#${m.number} is now a draft`;
			break;
		}
		if ((fresh.labels ?? []).includes(HELD_LABEL)) {
			stopped = `#${m.number} is now held`;
			break;
		}
		const verdict = await gatedVerdict(deps, pr, {
			// The batch merged it cleanly; GitHub may still be recomputing after the last merge.
			mergeableState: fresh.mergeableState === 'dirty' ? 'dirty' : 'clean',
			headSha: fresh.headSha,
			checkedSha: m.sha,
			runs: await deps.checkRuns(m.sha),
			deploys
		});
		if (!verdict.merge) {
			stopped = `#${m.number}: ${verdict.reason}`;
			break;
		}
		if (merged.length > 0) await deps.sleep(MERGE_GAP_MS);
		try {
			await deps.merge(m.number, m.sha);
		} catch (e) {
			stopped = `#${m.number}: merge refused, ${(e as Error).message}`;
			break;
		}
		merged.push(m.number);
		if (!isQuietHour(pacificHour(deps.now())))
			deploys += deploysAdded(merged.length - 1, batchMinutes);
		deps.log(`#${m.number}: merged ${m.sha.slice(0, 7)} (batch #${batch.number} green)`);
	}
	if (stopped) deps.log(`batch #${batch.number}: stopped, ${stopped}`);
	if (merged.length === st.members.length && deps.batch.treeOf) {
		try {
			const head = await deps.mainHead();
			const [got, want] = await Promise.all([
				deps.batch.treeOf(head),
				deps.batch.treeOf(batch.headSha)
			]);
			deps.log(
				got === want
					? `main ${head.slice(0, 7)} is the tree batch #${batch.number} tested`
					: `main ${head.slice(0, 7)} differs from the tree batch #${batch.number} tested; its own ci decides`
			);
		} catch (e) {
			deps.log(`could not compare main with the batch tree, ${(e as Error).message}`);
		}
	}
	return { merged, deploys, stopped };
}

/** Posts the shot rule's one comment on a PR (#1444), unless it is there already. */
async function noteMissingShots(deps: SweepDeps, n: number, bugs: number[]): Promise<void> {
	if (!deps.issueComments || !deps.comment) return;
	try {
		if (shotNoted(await deps.issueComments(n))) return;
		await deps.comment(n, shotRuleComment(bugs));
		deps.log(`#${n}: commented, bug PR shows no shot`);
	} catch (e) {
		deps.log(`#${n}: shot rule comment failed, ${(e as Error).message}`);
	}
}

// --- GitHub REST, for the workflow ------------------------------------------

export function githubDeps(
	repo: string,
	token: string,
	vercel?: { token: string; teamId: string; projectId: string },
	send = patientFetch()
): SweepDeps & StuckDeps & AsDavidDeps & ReviewDeps & ShotDeps & ReviewRecordDeps {
	async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
		const res = await send(`https://api.github.com/repos/${repo}${path}`, {
			method: init.method ?? 'GET',
			headers: {
				Accept: 'application/vnd.github+json',
				Authorization: `Bearer ${token}`,
				'X-GitHub-Api-Version': '2022-11-28',
				'User-Agent': 'robotech-merge-sweep',
				...(init.body ? { 'Content-Type': 'application/json' } : {})
			},
			...(init.body ? { body: JSON.stringify(init.body) } : {})
		});
		if (!res.ok) {
			const text = (await res.text()).slice(0, 300);
			throw new Error(`${init.method ?? 'GET'} ${path}: ${res.status} ${text}`);
		}
		// 204: no body (a ref deleted, a merge with nothing to merge).
		if (res.status === 204) return undefined as T;
		return (await res.json()) as T;
	}

	type RawPr = {
		number: number;
		draft: boolean;
		head: { sha: string; ref: string; repo: { full_name: string } | null };
		labels?: { name: string }[];
		mergeable_state?: string;
		body?: string | null;
		created_at?: string;
	};

	const deleteBranch = async (ref: string) => {
		try {
			await api(`/git/refs/heads/${ref}`, { method: 'DELETE' });
		} catch (e) {
			// Gone already.
			if (!/: (404|422) /.test((e as Error).message)) throw e;
		}
	};
	const postComment = async (n: number, body: string) => {
		await api(`/issues/${n}/comments`, { method: 'POST', body: { body } });
	};
	const treeOf = async (sha: string) =>
		(await api<{ commit: { tree: { sha: string } } }>(`/commits/${sha}`)).commit.tree.sha;
	const containsMain = async (sha: string, mainSha: string) => {
		// behind_by 0: every commit of main's head is in the PR's head.
		const c = await api<{ behind_by: number }>(`/compare/${mainSha}...${sha}`);
		return c.behind_by === 0;
	};
	const mainTree: MainTreeDeps = {
		treeOf,
		async recentCiRuns() {
			type RawWorkflowRun = {
				id: number;
				path?: string | null;
				repository?: { full_name?: string | null } | null;
				head_repository?: { full_name?: string | null } | null;
				head_branch?: string | null;
				head_sha?: string | null;
				head_commit?: { id?: string | null; tree_id?: string | null } | null;
				status?: string | null;
				conclusion?: string | null;
				created_at?: string | null;
			};
			const body = await api<{ workflow_runs: RawWorkflowRun[] }>(
				'/actions/workflows/ci.yml/runs?status=completed&per_page=50'
			);
			return (body.workflow_runs ?? []).map((r) => {
				const headSha = r.head_sha ?? '';
				return {
					id: r.id,
					path: r.path ?? '',
					repo: r.repository?.full_name ?? '',
					headRepo: r.head_repository?.full_name ?? null,
					headBranch: r.head_branch ?? null,
					headSha,
					treeSha:
						r.head_commit && r.head_commit.id === headSha ? (r.head_commit.tree_id ?? null) : null,
					status: r.status ?? '',
					conclusion: r.conclusion ?? null,
					createdAt: r.created_at ?? ''
				};
			});
		},
		async workflowJobs(runId) {
			type RawStep = { name: string; status: string; conclusion: string | null };
			type RawJob = {
				id: number;
				name: string;
				status: string;
				conclusion: string | null;
				steps?: RawStep[];
			};
			const out: WorkflowJob[] = [];
			for (let page = 1; page <= 3; page++) {
				const body = await api<{ jobs: RawJob[] }>(
					`/actions/runs/${runId}/jobs?filter=latest&per_page=100&page=${page}`
				);
				const rows = body.jobs ?? [];
				for (const j of rows) {
					out.push({
						id: j.id,
						name: j.name,
						status: j.status,
						conclusion: j.conclusion,
						steps: (j.steps ?? []).map((s) => ({
							name: s.name,
							status: s.status,
							conclusion: s.conclusion
						}))
					});
				}
				if (rows.length < 100) break;
			}
			return out;
		},
		async mainMoves() {
			// The repo's activity log, not main's push runs: a merge made with
			// GITHUB_TOKEN starts no run, which would hide that move.
			const rows = await api<{ timestamp: string; after: string }[]>(
				'/activity?ref=refs/heads/main&per_page=100'
			);
			return rows.map((m) => ({ at: m.timestamp, sha: m.after }));
		},
		contains: containsMain
	};

	const batch: BatchDeps = {
		async openBatches() {
			const out: BatchPr[] = [];
			for (let page = 1; page <= 10; page++) {
				const rows = await api<RawPr[]>(`/pulls?state=open&per_page=100&page=${page}`);
				for (const r of rows) {
					if (r.head.repo?.full_name !== repo || !isBatchRef(r.head.ref)) continue;
					out.push({
						number: r.number,
						ref: r.head.ref,
						headSha: r.head.sha,
						createdAt: r.created_at ?? new Date().toISOString(),
						state: parseBatchState(r.body ?? '')
					});
				}
				if (rows.length < 100) break;
			}
			return out.sort((a, b) => a.number - b.number);
		},
		async createBranch(ref, sha) {
			try {
				await api('/git/refs', { method: 'POST', body: { ref: `refs/heads/${ref}`, sha } });
			} catch (e) {
				// 422: left over from an earlier batch; reset it.
				if (!/: 422 /.test((e as Error).message)) throw e;
				await api(`/git/refs/heads/${ref}`, { method: 'PATCH', body: { sha, force: true } });
			}
		},
		async mergeInto(ref, sha, message) {
			try {
				const res = await api<{ sha: string } | undefined>('/merges', {
					method: 'POST',
					body: { base: ref, head: sha, commit_message: message }
				});
				return res ? 'merged' : 'nothing';
			} catch (e) {
				if (/: 409 /.test((e as Error).message)) return 'conflict';
				throw e;
			}
		},
		deleteBranch,
		async openPr(ref, title, body) {
			const pr = await api<{ number: number }>('/pulls', {
				method: 'POST',
				body: { title, head: ref, base: 'main', body, draft: false }
			});
			return pr.number;
		},
		async closeBatch(n, ref, why) {
			await postComment(n, `${why}\n\n---\n_Merge sweep (#1776)_`);
			await api(`/pulls/${n}`, { method: 'PATCH', body: { state: 'closed' } });
			await deleteBranch(ref);
		},
		async culpritMarks(n) {
			type RawComment = { body?: string; user: { login: string } | null };
			const out: { body: string }[] = [];
			for (let page = 1; page <= 10; page++) {
				const rows = await api<RawComment[]>(`/issues/${n}/comments?per_page=100&page=${page}`);
				for (const r of rows) {
					// Only the sweep's own notes count: anyone may comment on a public repo.
					if (STATUS_WRITERS.includes(r.user?.login ?? '')) out.push({ body: r.body ?? '' });
				}
				if (rows.length < 100) break;
			}
			return culpritShas(out);
		},
		comment: postComment,
		treeOf
	};

	return {
		repo,
		batch,
		mainTree,
		now: () => new Date(),
		sleep: (ms) => sleep(ms),
		log: (line) => console.log(line),
		async listOpenPrs() {
			const out: OpenPr[] = [];
			for (let page = 1; page <= 10; page++) {
				const rows = await api<RawPr[]>(`/pulls?state=open&per_page=100&page=${page}`);
				for (const r of rows) {
					out.push({
						number: r.number,
						draft: r.draft,
						headSha: r.head.sha,
						headRepo: r.head.repo?.full_name ?? null,
						headRef: r.head.ref,
						labels: (r.labels ?? []).map((l) => l.name),
						body: r.body ?? ''
					});
				}
				if (rows.length < 100) break;
			}
			return out;
		},
		async getPr(n) {
			// mergeable_state is computed lazily; `unknown` right after a push.
			// One retry after a short wait settles most of those.
			let pr = await api<RawPr>(`/pulls/${n}`);
			if (!pr.mergeable_state || pr.mergeable_state === 'unknown') {
				await sleep(3000);
				pr = await api<RawPr>(`/pulls/${n}`);
			}
			return {
				headSha: pr.head.sha,
				mergeableState: pr.mergeable_state ?? 'unknown',
				draft: pr.draft,
				labels: (pr.labels ?? []).map((l) => l.name)
			};
		},
		async checkRuns(sha) {
			const out: CheckRun[] = [];
			for (let page = 1; page <= 5; page++) {
				type RawRun = CheckRun & {
					details_url?: string | null;
					completed_at?: string | null;
					started_at?: string | null;
				};
				const body = await api<{ check_runs: RawRun[] }>(
					`/commits/${sha}/check-runs?per_page=100&page=${page}`
				);
				out.push(
					...body.check_runs.map((r) => ({
						id: r.id,
						name: r.name,
						status: r.status,
						conclusion: r.conclusion,
						detailsUrl: r.details_url ?? null,
						completedAt: r.completed_at ?? null,
						startedAt: r.started_at ?? null
					}))
				);
				if (body.check_runs.length < 100) break;
			}
			return out;
		},
		async mainCommits(since) {
			type RawCommit = {
				sha: string;
				parents: { sha: string }[];
				commit: { committer: { date: string } | null };
			};
			// Head first: a merge landing mid-listing then only adds commits
			// newer than the head we walk from.
			const head = await api<{ sha: string }>('/commits/main');
			const commits: MainCommit[] = [];
			for (let page = 1; page <= 10; page++) {
				const rows = await api<RawCommit[]>(
					`/commits?sha=main&since=${since.toISOString()}&per_page=100&page=${page}`
				);
				for (const r of rows) {
					commits.push({
						sha: r.sha,
						parents: r.parents.map((p) => p.sha),
						date: r.commit.committer?.date ?? ''
					});
				}
				if (rows.length < 100) break;
			}
			return { headSha: head.sha, commits };
		},
		...(vercel
			? {
					async vercelDeploys(since: Date) {
						const client = vercelClient({ token: vercel.token, teamId: vercel.teamId });
						const rows = await client.listProductionDeploymentsSince(
							vercel.projectId,
							since.getTime()
						);
						return countBuiltSince(rows, since.getTime());
					}
				}
			: {}),
		async mainHead() {
			return (await api<{ sha: string }>('/commits/main')).sha;
		},
		containsMain,
		async prActivity(n, sha) {
			const commit = await api<{ commit: { committer: { date: string } | null } }>(
				`/commits/${sha}`
			);
			type RawComment = { created_at: string; body?: string; user: { login: string } | null };
			const comments: { createdAt: string; body: string; author: string }[] = [];
			for (let page = 1; page <= 10; page++) {
				const rows = await api<RawComment[]>(`/issues/${n}/comments?per_page=100&page=${page}`);
				for (const r of rows) {
					comments.push({
						createdAt: r.created_at,
						body: r.body ?? '',
						author: r.user?.login ?? ''
					});
				}
				if (rows.length < 100) break;
			}
			return { lastCommitAt: commit.commit.committer?.date ?? '', comments };
		},
		async recentComments(since) {
			type RawComment = {
				id: number;
				user: { id: number } | null;
				body?: string;
				created_at: string;
				html_url: string;
				issue_url: string;
				performed_via_github_app?: { slug: string } | null;
			};
			const out: RecentComment[] = [];
			for (let page = 1; page <= 10; page++) {
				const rows = await api<RawComment[]>(
					`/issues/comments?since=${since.toISOString()}&sort=created&direction=desc&per_page=100&page=${page}`
				);
				for (const r of rows) {
					out.push({
						id: r.id,
						issue: Number(/\/issues\/(\d+)$/.exec(r.issue_url)?.[1] ?? 0),
						userId: r.user?.id ?? 0,
						body: r.body ?? '',
						viaApp: r.performed_via_github_app?.slug ?? null,
						createdAt: r.created_at,
						url: r.html_url
					});
				}
				if (rows.length < 100) break;
			}
			return out;
		},
		async issueLabels(n) {
			const issue = await api<{ labels?: ({ name?: string } | string)[] }>(`/issues/${n}`);
			return (issue.labels ?? []).map((l) => (typeof l === 'string' ? l : (l.name ?? '')));
		},
		async issueComments(n) {
			const out: { body: string }[] = [];
			for (let page = 1; page <= 10; page++) {
				const rows = await api<{ body?: string }[]>(
					`/issues/${n}/comments?per_page=100&page=${page}`
				);
				for (const r of rows) out.push({ body: r.body ?? '' });
				if (rows.length < 100) break;
			}
			return out;
		},
		async ensureLabel() {
			const def = LABELS.find((l) => l.name === STUCK_LABEL);
			if (!def) return;
			try {
				await api('/labels', { method: 'POST', body: def });
			} catch (e) {
				// 422: it exists already.
				if (!/: 422 /.test((e as Error).message)) throw e;
			}
		},
		async addLabel(n) {
			await api(`/issues/${n}/labels`, { method: 'POST', body: { labels: [STUCK_LABEL] } });
		},
		async removeLabel(n) {
			try {
				await api(`/issues/${n}/labels/${STUCK_LABEL}`, { method: 'DELETE' });
			} catch (e) {
				// 404: already gone.
				if (!/: 404 /.test((e as Error).message)) throw e;
			}
		},
		async comment(n, body) {
			await api(`/issues/${n}/comments`, { method: 'POST', body: { body } });
		},
		async recordStuck(n, key) {
			await writeStatus(api, n, { kind: 'stuck', key }, { now: new Date() });
		},
		async clashPaths(sha) {
			type Compare = { merge_base_commit: { sha: string }; files?: { filename: string }[] };
			const names = (c: Compare) => (c.files ?? []).map((f) => f.filename);
			const pr = await api<Compare>(`/compare/main...${sha}`);
			const main = await api<Compare>(`/compare/${pr.merge_base_commit.sha}...main`);
			return { pr: names(pr), main: names(main) };
		},
		async prFiles(n) {
			type RawFile = { filename: string; previous_filename?: string };
			const out: string[] = [];
			for (let page = 1; page <= 30; page++) {
				const rows = await api<RawFile[]>(`/pulls/${n}/files?per_page=100&page=${page}`);
				for (const r of rows)
					out.push(r.filename, ...(r.previous_filename ? [r.previous_filename] : []));
				if (rows.length < 100) break;
			}
			return out;
		},
		async reviewStatuses(sha) {
			type RawStatus = {
				id: number;
				state: string;
				context: string;
				creator: { login: string } | null;
				created_at?: string;
				description?: string | null;
				target_url?: string | null;
			};
			const out: ReviewStatus[] = [];
			for (let page = 1; page <= 10; page++) {
				const rows = await api<RawStatus[]>(`/commits/${sha}/statuses?per_page=100&page=${page}`);
				for (const r of rows) {
					out.push({
						id: r.id,
						sha,
						context: r.context,
						state: r.state,
						creator: r.creator?.login ?? null,
						...(r.created_at ? { createdAt: r.created_at } : {}),
						description: r.description ?? null,
						targetUrl: r.target_url ?? null
					});
				}
				if (rows.length < 100) break;
			}
			return out;
		},
		async reviewComments(n) {
			type RawComment = {
				id: number;
				user: { login: string } | null;
				body?: string;
				created_at: string;
				html_url: string;
			};
			const out: ReviewComment[] = [];
			for (let page = 1; page <= 10; page++) {
				const rows = await api<RawComment[]>(`/issues/${n}/comments?per_page=100&page=${page}`);
				for (const r of rows) {
					out.push({
						id: r.id,
						author: r.user?.login ?? '',
						body: r.body ?? '',
						createdAt: r.created_at,
						url: r.html_url
					});
				}
				if (rows.length < 100) break;
			}
			return out;
		},
		async setReviewStatus(s) {
			await api(`/statuses/${s.sha}`, {
				method: 'POST',
				body: {
					state: s.state,
					context: s.context,
					description: s.description,
					target_url: s.targetUrl
				}
			});
		},
		async merge(n, sha) {
			await api(`/pulls/${n}/merge`, { method: 'PUT', body: { merge_method: 'merge', sha } });
		},
		reviewCarry: {
			async commit(sha) {
				type RawCommit = { sha: string; parents: { sha: string }[]; commit: { message: string } };
				const c = await api<RawCommit>(`/commits/${sha}`);
				return { sha: c.sha, parents: c.parents.map((p) => p.sha), message: c.commit.message };
			},
			async inMain(sha, main) {
				const c = await api<{ status: string }>(`/compare/${sha}...${main}`);
				return c.status === 'identical' || c.status === 'ahead';
			},
			async prDiff(sha, main) {
				type RawFile = {
					filename: string;
					previous_filename?: string;
					status: string;
					sha?: string | null;
					patch?: string;
				};
				const c = await api<{ files?: RawFile[] }>(`/compare/${main}...${sha}`);
				const files = c.files ?? [];
				return {
					// GitHub lists at most 300 files on a compare.
					complete: files.length < 300,
					files: files.map((f) => ({
						filename: f.filename,
						previousFilename: f.previous_filename ?? null,
						status: f.status,
						blobSha: f.sha ?? null,
						patch: f.patch ?? null
					}))
				};
			},
			async setReviewStatus(s) {
				await api(`/statuses/${s.sha}`, {
					method: 'POST',
					body: {
						state: s.state,
						context: s.context,
						description: s.description,
						...(s.targetUrl ? { target_url: s.targetUrl } : {})
					}
				});
			}
		}
	};
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const repo = process.env['GH_REPO'];
	const token = process.env['GH_TOKEN'];
	if (!repo || !token) throw new Error('GH_REPO and GH_TOKEN must be set');
	const vToken = process.env['VERCEL_TOKEN'];
	const vTeam = process.env['VERCEL_ORG_ID'];
	const vProject = process.env['VERCEL_PROJECT_ID'];
	const vercel =
		vToken && vTeam && vProject ? { token: vToken, teamId: vTeam, projectId: vProject } : undefined;
	if (!vercel) console.log('no Vercel credentials; the deploy cap counts merges, not deploys');
	let refusedUntil: string | null = null;
	// Printed however the run ends, an early exit or a throw included (#2975).
	const calls = countCalls();
	process.on('exit', () => console.log(calls.line()));
	const send = patientFetch(calls.send, undefined, undefined, (until) => (refusedUntil = until));
	const deps = githubDeps(repo, token, vercel, send);
	if (process.argv.includes('--dry-run')) {
		// Only the red-ci pass (#1536), read-only: it logs what it would file.
		const actions = await runRedCi(redDeps(deps, token, true, calls.send));
		console.log(`[dry-run] red ci: ${actions.length} report${actions.length === 1 ? '' : 's'}`);
		process.exit(0);
	}
	// Before merging, so a Pass read now merges in this same run (#1635).
	try {
		await runReviewRecordPass(deps);
	} catch (e) {
		console.log(`review record pass failed: ${(e as Error).message}`);
	}
	// Main's own ci (#1678): the red-ci bugs, and the tests a red PR fails.
	const red = redDeps(deps, token, false, calls.send);
	let bugs: Promise<RedBug[]> | null = null;
	const openRedBugs = () => (bugs ??= red.openRedBugs());
	const merged = await runSweep({ ...deps, openRedBugs });
	console.log(merged.length ? `merged ${merged.map((n) => `#${n}`).join(', ')}` : 'merged none');
	try {
		await runStuckPass(
			{
				...deps,
				async redMainBug(_sha, runs) {
					const open = await openRedBugs();
					if (open.length === 0) return null;
					const run = await failingRun(runs, (job) => red.failedTests(job), deps.log);
					return run ? redBugFor(run.keys, open) : null;
				}
			},
			merged
		);
	} catch (e) {
		console.log(`stuck pass failed: ${(e as Error).message}`);
	}
	try {
		await runRedCi(redDeps(deps, token, false, calls.send));
	} catch (e) {
		console.log(`red ci pass failed: ${(e as Error).message}`);
	}
	try {
		await runAsDavidPass(deps);
	} catch (e) {
		console.log(`as-David pass failed: ${(e as Error).message}`);
	}
	// The passes above log a refusal and carry on, so say here that the sweep
	// was cut short instead of ending green (#2863).
	if (refusedUntil) {
		console.log(
			`::error::GitHub rate limit cut this sweep short; the quota resets at ${refusedUntil}`
		);
		process.exitCode = 1;
	}
}
