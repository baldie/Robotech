import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	CI_WORKFLOW_PATH,
	DEPLOY_CAP,
	FULL_CI_STEPS,
	MERGE_GAP_MS,
	candidates,
	capAllows,
	checksGreen,
	longWaits,
	decide,
	deploysAdded,
	deploysInLastDay,
	findGreenTreeRun,
	githubDeps,
	isFullCiRun,
	readReviewGate,
	runSweep,
	mainState,
	fixesMain,
	runStuckPass,
	decideStuck,
	isAgentPr,
	isIdle,
	runIdOf,
	sameTreeCiCandidates,
	stuckCauses,
	stuckComment,
	stuckKey,
	flaggedKeys,
	isRed,
	onlyCancelledRed,
	STUCK_LABEL,
	FOOTER_RULE_SINCE,
	asDavidNote,
	notedIds,
	runAsDavidPass,
	unsignedAgentComments,
	type AsDavidDeps,
	type CiWorkflowRun,
	type MainTreeDeps,
	type RecentComment,
	type StuckDeps,
	type CheckRun,
	type MainCommit,
	type OpenPr,
	type SweepDeps,
	type BatchDeps,
	type WorkflowJob
} from './merge-sweep.ts';
import { ciDrift } from './ci-drift.ts';
import { countCalls } from './github-calls.ts';
import { patientFetch } from './rate-limit.ts';
import {
	batchBody,
	batchOutcome,
	culpritComment,
	culpritShas,
	isCulprit,
	nextSuspects,
	parseBatchState,
	parseMemberTdd,
	isPipelineOnly,
	planBatch,
	planLane,
	settledRun,
	tddLines,
	type BatchPr
} from './merge-batch.ts';
import type { ReviewGate, ReviewStatus } from './review-gate.ts';
import { AGENT_MARKERS, CLOUD_FOOTER, DAVID_ID } from './agent-comment.ts';
import { renderStatus } from './status.ts';

/** A PR status comment recording the stuck key the sweep flagged (#1414). */
const flaggedStatus = (sha: string, causes: { cause: string }[]) =>
	renderStatus({
		state: 'open',
		stuck: stuckKey(sha, causes as Parameters<typeof stuckKey>[1]),
		updated: '2026-12-14T00:00:00Z'
	});

const REPO = 'baldie/Robotech';
const pr = (number: number, over: Partial<OpenPr> = {}): OpenPr => ({
	number,
	draft: false,
	headSha: `sha${number}`,
	headRepo: REPO,
	...over
});
let nextId = 1;
const run = (name: string, conclusion: string | null, status = 'completed'): CheckRun => ({
	id: nextId++,
	name,
	status,
	conclusion
});
const GREEN = (): CheckRun[] => [run('ci', 'success'), run('visual', 'success')];

/**
 * #1973: PR #1615's `visual`, check run 152893871433, exactly as GitHub left
 * it: `in_progress`, yet concluded `success` with a `completed_at`.
 */
const HUNG_VISUAL = (): CheckRun => ({
	id: 152893871433,
	name: 'visual',
	status: 'in_progress',
	conclusion: 'success',
	completedAt: '2026-12-15T20:43:02Z',
	startedAt: '2026-12-15T20:20:11Z'
});
/** A check that is genuinely still running: no conclusion, no completed_at. */
const RUNNING = (name: string): CheckRun => ({
	id: nextId++,
	name,
	status: 'in_progress',
	conclusion: null,
	completedAt: null,
	startedAt: '2026-12-15T20:20:11Z'
});

describe('settled check runs (#1973)', () => {
	it('reads an in_progress run with a conclusion and completed_at as completed', () => {
		expect(settledRun(HUNG_VISUAL()).status).toBe('completed');
		expect(checksGreen([run('ci', 'success'), HUNG_VISUAL()])).toEqual({
			green: true,
			reason: 'ci and visual green'
		});
		expect(batchOutcome([run('ci', 'success'), HUNG_VISUAL()], ['ci', 'visual'])).toEqual({
			kind: 'green'
		});
	});

	it('keeps a genuinely running check counted as running', () => {
		expect(checksGreen([run('ci', 'success'), RUNNING('visual')])).toEqual({
			green: false,
			reason: 'visual in_progress'
		});
		expect(batchOutcome([run('ci', 'success'), RUNNING('visual')], ['ci', 'visual'])).toEqual(
			expect.objectContaining({ kind: 'pending', reason: 'visual in_progress' })
		);
		// A conclusion alone, without completed_at, is not enough.
		const half = { ...HUNG_VISUAL(), completedAt: null };
		expect(checksGreen([run('ci', 'success'), half]).green).toBe(false);
	});

	it('still needs success: a hung run that concluded failure is red, not green', () => {
		const failed = { ...HUNG_VISUAL(), conclusion: 'failure' };
		expect(checksGreen([run('ci', 'success'), failed])).toEqual({
			green: false,
			reason: 'visual failure'
		});
		expect(batchOutcome([run('ci', 'success'), failed], ['ci', 'visual']).kind).toBe('red');
	});

	it("settles main's ci the same way", () => {
		const hungCi = { ...HUNG_VISUAL(), name: 'ci' };
		expect(mainState('h', [hungCi])).toMatchObject({ green: true, ci: 'success' });
		expect(mainState('h', [RUNNING('ci')])).toMatchObject({ green: false, ci: 'in_progress' });
	});

	it('logs the age of a required check running over 2 h', () => {
		const now = new Date('2026-12-17T20:20:11Z');
		expect(longWaits([run('ci', 'success'), RUNNING('visual')], now)).toEqual([
			'visual in_progress for 48h'
		]);
		expect(longWaits([run('ci', 'success'), HUNG_VISUAL()], now)).toEqual([]);
		expect(
			longWaits([run('ci', 'success'), RUNNING('visual')], new Date('2026-12-15T21:20:11Z'))
		).toEqual([]);
	});
});

describe('candidates', () => {
	it('drops drafts (Tower holds a PR by marking it draft) and fork heads, oldest first', () => {
		const got = candidates(
			[
				pr(9),
				pr(3, { draft: true }),
				pr(5, { headRepo: 'stranger/Robotech' }),
				pr(6, { headRepo: null }),
				pr(2)
			],
			REPO
		);
		expect(got.map((p) => p.number)).toEqual([2, 9]);
	});
});

describe('checksGreen', () => {
	it('needs both ci and visual to have succeeded', () => {
		expect(checksGreen(GREEN()).green).toBe(true);
		expect(checksGreen([run('ci', 'success')])).toEqual({
			green: false,
			reason: 'no visual check'
		});
		expect(checksGreen([run('ci', 'failure'), run('visual', 'success')]).reason).toBe('ci failure');
		expect(checksGreen([run('ci', 'success'), run('visual', null, 'in_progress')]).reason).toBe(
			'visual in_progress'
		);
	});
	it('ignores the visual shards and other checks', () => {
		const runs = [...GREEN(), run('visual 1/3', 'failure'), run('lock', 'skipped')];
		expect(checksGreen(runs).green).toBe(true);
	});
	it('never counts a `ci <part>` job as ci (#1116)', () => {
		const parts = ['ci fast', 'ci sweep 1/3', 'ci assets', 'ci build'].map((n) =>
			run(n, 'success')
		);
		expect(checksGreen([...parts, run('visual', 'success')]).reason).toBe('no ci check');
		const red = [...GREEN(), run('ci sweep 2/3', 'failure')];
		expect(checksGreen(red).green).toBe(true);
		expect(stuckCauses('clean', red)).toEqual([]);
	});
	it('judges a re-run check by its latest run', () => {
		expect(
			checksGreen([run('ci', 'failure'), run('visual', 'success'), run('ci', 'success')]).green
		).toBe(true);
		expect(
			checksGreen([run('ci', 'success'), run('visual', 'success'), run('ci', 'failure')]).green
		).toBe(false);
	});
});

/** A first-parent chain, newest first, each with a side parent like a merge. */
function chain(dates: string[]): MainCommit[] {
	return dates.map((date, i) => ({
		sha: `m${i}`,
		parents: [`m${i + 1}`, `branch${i}`],
		date
	}));
}

describe('deploysInLastDay', () => {
	// 2026-07-15 20:00 UTC is 13:00 PDT.
	const NOW = new Date('2026-07-15T20:00:00Z');

	it('counts first-parent commits from 06:00 to 21:59 Pacific within 24 h', () => {
		const commits = chain([
			'2026-07-15T19:00:00Z', // 12:00 PDT, counts
			'2026-07-15T13:30:00Z', // 06:30 PDT, counts
			'2026-07-15T12:59:00Z', // 05:59 PDT, quiet
			'2026-07-15T05:00:00Z', // 22:00 PDT the day before, quiet
			'2026-07-15T04:59:00Z', // 21:59 PDT, counts
			'2026-07-14T20:30:00Z', // 13:30 PDT yesterday, counts (23.5 h ago)
			'2026-07-14T19:59:00Z' // 24 h + 1 min ago, out of the window
		]);
		expect(deploysInLastDay(commits, 'm0', NOW)).toBe(4);
	});
	it('reads the hour with daylight saving: 14:00 UTC is 06:00 PST in winter', () => {
		const winterNow = new Date('2026-01-15T20:00:00Z');
		expect(deploysInLastDay(chain(['2026-01-15T14:00:00Z']), 'm0', winterNow)).toBe(1);
		expect(deploysInLastDay(chain(['2026-01-15T13:59:00Z']), 'm0', winterNow)).toBe(0);
	});
	it('does not count commits merged in from side branches', () => {
		const commits = [
			...chain(['2026-07-15T19:00:00Z']),
			{ sha: 'branch0', parents: ['x'], date: '2026-07-15T18:00:00Z' }
		];
		expect(deploysInLastDay(commits, 'm0', NOW)).toBe(1);
	});
	it('stops at a commit it was not given', () => {
		expect(deploysInLastDay([], 'm0', NOW)).toBe(0);
	});
});

describe('capAllows', () => {
	it('merges only while count + 1 stays under the cap', () => {
		expect(capAllows(DEPLOY_CAP - 2)).toBe(true);
		expect(capAllows(DEPLOY_CAP - 1)).toBe(false);
		expect(capAllows(DEPLOY_CAP)).toBe(false);
	});
});

describe('deploysAdded', () => {
	it('one per merge without batching', () => {
		expect([0, 1, 2].map((n) => deploysAdded(n, 0))).toEqual([1, 1, 1]);
	});
	it("two for a run's first merge with batching, then none", () => {
		expect([0, 1, 2].map((n) => deploysAdded(n, 8))).toEqual([2, 0, 0]);
	});
});

describe('decide', () => {
	const base = { mergeableState: 'clean', headSha: 'a', checkedSha: 'a', deploys: 0 };
	it('merges a clean, green PR under the cap', () => {
		expect(decide({ ...base, runs: GREEN() }).merge).toBe(true);
	});
	it('skips a PR whose head moved, that is not clean, or not green', () => {
		expect(decide({ ...base, headSha: 'b', runs: GREEN() }).merge).toBe(false);
		for (const state of ['behind', 'dirty', 'blocked', 'unstable', 'unknown']) {
			expect(decide({ ...base, mergeableState: state, runs: GREEN() })).toEqual({
				merge: false,
				reason: `mergeable_state ${state}`
			});
		}
		expect(decide({ ...base, runs: [run('ci', 'success')] }).merge).toBe(false);
	});
	it('stops the sweep at the cap', () => {
		const v = decide({ ...base, deploys: DEPLOY_CAP - 1, runs: GREEN() });
		expect(v).toMatchObject({ merge: false, stop: true });
	});
});

describe('runSweep', () => {
	function fake(over: Partial<SweepDeps> & { states?: Record<number, string> } = {}) {
		const merges: [number, string][] = [];
		const sleeps: number[] = [];
		const lines: string[] = [];
		const prs = [pr(1), pr(2), pr(3, { draft: true })];
		const deps: SweepDeps = {
			repo: REPO,
			now: () => new Date('2026-07-15T20:00:00Z'),
			sleep: async (ms) => void sleeps.push(ms),
			log: (l) => void lines.push(l),
			listOpenPrs: async () => prs,
			getPr: async (n) => ({
				headSha: `sha${n}`,
				mergeableState: over.states?.[n] ?? 'clean',
				draft: false
			}),
			checkRuns: async () => GREEN(),
			mainCommits: async () => ({ headSha: 'm0', commits: chain(['2026-07-15T19:00:00Z']) }),
			merge: async (n, sha) => void merges.push([n, sha]),
			prFiles: async () => ['src/render/x.ts'],
			reviewStatuses: async () => [],
			...over
		};
		return { deps, merges, sleeps, lines };
	}

	it('merges every ready PR pinned to its head SHA, 30 s apart, skipping drafts', async () => {
		const f = fake();
		expect(await runSweep(f.deps)).toEqual([1, 2]);
		expect(f.merges).toEqual([
			[1, 'sha1'],
			[2, 'sha2']
		]);
		expect(f.sleeps).toEqual([MERGE_GAP_MS]);
	});
	it('skips a PR that is not clean and carries on', async () => {
		const f = fake({ states: { 1: 'behind' } });
		expect(await runSweep(f.deps)).toEqual([2]);
		expect(f.sleeps).toEqual([]);
		expect(f.lines).toContain('#1: skip, mergeable_state behind');
	});
	it('counts its own merges toward the cap and stops there', async () => {
		const commits = chain(Array.from({ length: DEPLOY_CAP - 2 }, () => '2026-07-15T19:00:00Z'));
		const f = fake({ batchMinutes: 0, mainCommits: async () => ({ headSha: 'm0', commits }) });
		expect(await runSweep(f.deps)).toEqual([1]);
		expect(f.lines.some((l) => l.startsWith('#2: skip, deploy cap'))).toBe(true);
	});
	it('counts Vercel production builds, not merges, when it can (#1014)', async () => {
		// 120 merges today, but batching made only 40 builds: the sweep goes on.
		const commits = chain(Array.from({ length: 120 }, () => '2026-07-15T19:00:00Z'));
		let sinceAsked: Date | null = null;
		const f = fake({
			mainCommits: async () => ({ headSha: 'm0', commits }),
			vercelDeploys: async (since) => {
				sinceAsked = since;
				return 40;
			}
		});
		expect(await runSweep(f.deps)).toEqual([1, 2]);
		expect(sinceAsked).toEqual(new Date('2026-07-14T20:00:00Z'));
		expect(f.lines[0]).toBe('40 production builds on Vercel in the last 24 h (cap 90)');
	});
	it('stops at the cap counted in Vercel builds', async () => {
		const f = fake({ vercelDeploys: async () => DEPLOY_CAP - 1 });
		expect(await runSweep(f.deps)).toEqual([]);
		expect(f.lines.some((l) => l.startsWith('#1: skip, deploy cap: 89 deploys'))).toBe(true);
	});
	it('with batching, a run reserves two builds for its first merge and none after', async () => {
		// 87 + 2 = 89 after #1; #2 checks 89 + 1 < 90 and stops.
		const f = fake({ vercelDeploys: async () => DEPLOY_CAP - 3 });
		expect(await runSweep(f.deps)).toEqual([1]);
		const g = fake({ vercelDeploys: async () => DEPLOY_CAP - 4 });
		expect(await runSweep(g.deps)).toEqual([1, 2]);
	});
	it('falls back to counting merges when Vercel cannot be read', async () => {
		const commits = chain(Array.from({ length: DEPLOY_CAP }, () => '2026-07-15T19:00:00Z'));
		const f = fake({
			mainCommits: async () => ({ headSha: 'm0', commits }),
			vercelDeploys: async () => {
				throw new Error('Vercel GET /v6/deployments failed: 500');
			}
		});
		expect(await runSweep(f.deps)).toEqual([]);
		expect(f.lines[0]).toMatch(/could not count Vercel deploys .*counting merges instead/);
	});
	it('carries on when GitHub refuses a merge', async () => {
		const f = fake({
			merge: async (n) => {
				if (n === 1) throw new Error('409 Head branch was modified');
			}
		});
		expect(await runSweep(f.deps)).toEqual([2]);
	});
	it('reads nothing more when there is nothing to sweep', async () => {
		let read = false;
		const f = fake({
			listOpenPrs: async () => [pr(3, { draft: true })],
			mainCommits: async () => {
				read = true;
				return { headSha: 'm0', commits: [] };
			}
		});
		expect(await runSweep(f.deps)).toEqual([]);
		expect(read).toBe(false);
	});
});

// --- Stuck agent PRs (#1024) -------------------------------------------------

const NOW = new Date('2026-12-12T18:00:00Z');
const AGO = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const red = (name: string, runId: number): CheckRun => ({
	...run(name, 'failure'),
	detailsUrl: `https://github.com/${REPO}/actions/runs/${runId}/job/9`
});
const idle = (comments: { createdAt: string; body: string }[] = []) => ({
	lastCommitAt: AGO(45),
	comments
});

describe('isAgentPr', () => {
	it('takes only non-draft agent branches in this repo (#2132)', () => {
		expect(isAgentPr(pr(1, { headRef: 'issue-1024' }), REPO)).toBe(true);
		expect(isAgentPr(pr(1, { headRef: 'keel/daily-audit-2026-12-19' }), REPO)).toBe(true);
		expect(isAgentPr(pr(1, { headRef: 'codex/traversal-2112' }), REPO)).toBe(true);
		expect(isAgentPr(pr(1, { headRef: 'lark/ideas-2026-12-19' }), REPO)).toBe(true);
		expect(isAgentPr(pr(1, { headRef: 'mach/sweep-fix' }), REPO)).toBe(true);
		expect(isAgentPr(pr(1, { headRef: 'david/tweak' }), REPO)).toBe(false);
		expect(isAgentPr(pr(1, { headRef: 'issue-1', draft: true }), REPO)).toBe(false);
		expect(isAgentPr(pr(1, { headRef: 'codex/traversal-2112', draft: true }), REPO)).toBe(false);
		expect(isAgentPr(pr(1, { headRef: 'issue-1', headRepo: 'x/Robotech' }), REPO)).toBe(false);
	});
});

describe('stuckCauses', () => {
	it('names a conflict, a red ci and a red visual, with the run id', () => {
		expect(stuckCauses('dirty', GREEN())).toEqual([{ cause: 'conflict' }]);
		const ci = stuckCauses('blocked', [red('ci', 111), run('visual', 'success')]);
		expect(ci).toMatchObject([{ cause: 'ci red', runId: 111 }]);
		const both = stuckCauses('dirty', [run('ci', 'success'), red('visual', 222)]);
		expect(both.map((c) => c.cause)).toEqual(['conflict', 'visual red']);
		expect(both[1]?.runId).toBe(222);
	});
	it('finds nothing in a wait: behind, running, green, or a red run since re-run green', () => {
		expect(stuckCauses('behind', GREEN())).toEqual([]);
		expect(
			stuckCauses('blocked', [run('ci', null, 'in_progress'), run('visual', null, 'queued')])
		).toEqual([]);
		expect(stuckCauses('clean', GREEN())).toEqual([]);
		expect(
			stuckCauses('blocked', [red('ci', 1), run('visual', 'success'), run('ci', 'success')])
		).toEqual([]);
	});
	it('counts a cancelled run red, as any conclusion but success, skipped or neutral (#1443)', () => {
		const cancelled = { ...run('ci', 'cancelled'), detailsUrl: `https://x/actions/runs/333/job/1` };
		expect(stuckCauses('unstable', [cancelled, run('visual', 'success')])).toMatchObject([
			{ cause: 'ci red', runId: 333 }
		]);
		for (const c of ['failure', 'timed_out', 'cancelled', 'action_required', 'stale', null]) {
			expect(isRed(run('ci', c))).toBe(true);
		}
		for (const c of ['success', 'skipped', 'neutral']) expect(isRed(run('ci', c))).toBe(false);
		expect(isRed(run('ci', null, 'in_progress'))).toBe(false);
	});
	it('tells a head whose only red checks were cancelled from one with a real failure (#1443)', () => {
		expect(onlyCancelledRed([run('ci', 'cancelled'), run('visual', 'success')])).toBe(true);
		expect(onlyCancelledRed([run('ci', 'cancelled'), run('visual', 'failure')])).toBe(false);
		expect(onlyCancelledRed(GREEN())).toBe(false);
		// A cancelled run since re-run red is a real failure.
		expect(onlyCancelledRed([run('ci', 'cancelled'), run('ci', 'failure')])).toBe(false);
	});
	it('falls back to the check run id without an Actions link', () => {
		const r = run('ci', 'failure');
		expect(runIdOf(r)).toBe(r.id);
	});
});

describe('isIdle', () => {
	it('needs 30 minutes since the last commit and the last comment', () => {
		expect(isIdle(AGO(30), [], NOW)).toBe(true);
		expect(isIdle(AGO(29), [], NOW)).toBe(false);
		expect(isIdle(AGO(90), [{ createdAt: AGO(10) }], NOW)).toBe(false);
		expect(isIdle(AGO(90), [{ createdAt: AGO(40) }], NOW)).toBe(true);
		expect(isIdle('', [], NOW)).toBe(false);
	});
});

describe('decideStuck', () => {
	const base = {
		labelled: false,
		headSha: 'abc1234',
		mergeableState: 'dirty',
		runs: GREEN(),
		now: NOW
	};
	it('flags an idle conflicting PR', () => {
		const a = decideStuck({ ...base, activity: idle() });
		expect(a).toMatchObject({ kind: 'flag', causes: [{ cause: 'conflict' }] });
	});
	it('waits while the PR saw a commit or comment in the last 30 min', () => {
		expect(decideStuck({ ...base, activity: { lastCommitAt: AGO(5), comments: [] } }).kind).toBe(
			'none'
		);
		expect(
			decideStuck({ ...base, activity: idle([{ createdAt: AGO(5), body: 'working on it' }]) }).kind
		).toBe('none');
	});
	it('does not comment again while the label is on', () => {
		const flagged = flaggedStatus('abc1234', [{ cause: 'conflict' }]);
		const a = decideStuck({
			...base,
			labelled: true,
			activity: idle([{ createdAt: AGO(40), body: flagged }])
		});
		expect(a).toEqual({ kind: 'none', reason: 'still flagged' });
	});
	it('removes the label once green and clean', () => {
		const a = decideStuck({ ...base, labelled: true, mergeableState: 'clean', activity: idle() });
		expect(a).toEqual({ kind: 'unflag', reason: 'green and clean' });
	});
	it('removes the label on a new commit, even before it is green', () => {
		const flagged = flaggedStatus('0ed0000', [{ cause: 'conflict' }]);
		const a = decideStuck({
			...base,
			labelled: true,
			mergeableState: 'blocked',
			runs: [run('ci', null, 'in_progress')],
			activity: { lastCommitAt: AGO(1), comments: [{ createdAt: AGO(40), body: flagged }] }
		});
		expect(a).toEqual({ kind: 'unflag', reason: 'new commit since it was flagged' });
	});
	it('labels an idle PR whose ci run was cancelled (#1443)', () => {
		const a = decideStuck({
			...base,
			mergeableState: 'unstable',
			runs: [run('ci', 'cancelled'), run('visual', 'success')],
			activity: idle()
		});
		expect(a).toMatchObject({ kind: 'flag', causes: [{ cause: 'ci red' }] });
	});
	it('ignores a marker whose commit field is not a SHA (#1443)', () => {
		const hand = '<!-- stuck: tower ci-timeout -->';
		expect(flaggedKeys([{ body: hand }])).toEqual([]);
		const a = decideStuck({
			...base,
			labelled: true,
			mergeableState: 'unstable',
			runs: [run('ci', 'cancelled'), run('visual', 'success')],
			activity: idle([{ createdAt: AGO(40), body: hand }])
		});
		expect(a).toEqual({ kind: 'none', reason: 'still flagged' });
	});
	it('reads a short SHA in a marker as the head it abbreviates', () => {
		const flagged = flaggedStatus('abc1234', [{ cause: 'conflict' }]);
		const a = decideStuck({
			...base,
			headSha: `abc1234${'0'.repeat(33)}`,
			labelled: true,
			activity: idle([{ createdAt: AGO(40), body: flagged }])
		});
		expect(a).toEqual({ kind: 'none', reason: 'still flagged' });
	});
	it('leaves alone a PR whose label was removed by hand, until something changes', () => {
		const flagged = flaggedStatus('abc1234', [{ cause: 'conflict' }]);
		const comments = [{ createdAt: AGO(40), body: flagged }];
		expect(decideStuck({ ...base, activity: idle(comments) }).kind).toBe('none');
		// Same commit, a new cause: flagged again.
		const again = decideStuck({
			...base,
			runs: [red('ci', 5), run('visual', 'success')],
			activity: idle(comments)
		});
		expect(again.kind).toBe('flag');
	});
});

describe('stuckComment', () => {
	it('names each cause and the failing run, and carries no stuck tag (#1414)', () => {
		const body = stuckComment('abc1234def', [
			{ cause: 'conflict' },
			{ cause: 'visual red', runId: 77, url: 'https://x/actions/runs/77/job/1' }
		]);
		expect(body).toContain('**conflict**');
		expect(body).toContain('**visual red**: [run 77](https://x/actions/runs/77/job/1)');
		expect(body).not.toContain('<!--');
		expect(flaggedKeys([{ body }])).toEqual([]);
	});
});

describe('runStuckPass', () => {
	function fake(over: Partial<StuckDeps> = {}) {
		const calls: string[] = [];
		const deps: StuckDeps = {
			repo: REPO,
			now: () => NOW,
			log: () => {},
			listOpenPrs: async () => [
				pr(1, { headRef: 'issue-1' }),
				pr(2, { headRef: 'issue-2', labels: [STUCK_LABEL] }),
				pr(3, { headRef: 'david/x' }),
				pr(4, { headRef: 'issue-4' })
			],
			getPr: async (n) => ({
				headSha: `sha${n}`,
				mergeableState: n === 2 ? 'clean' : 'dirty',
				draft: false
			}),
			checkRuns: async () => GREEN(),
			prActivity: async (n) => {
				calls.push(`activity ${n}`);
				return n === 4 ? { lastCommitAt: AGO(2), comments: [] } : idle();
			},
			ensureLabel: async () => void calls.push('ensure'),
			addLabel: async (n) => void calls.push(`label ${n}`),
			removeLabel: async (n) => void calls.push(`unlabel ${n}`),
			comment: async (n, body) => void calls.push(`comment ${n} ${body.split('\n')[0]}`),
			recordStuck: async (n, key) => void calls.push(`record ${n} ${key}`),
			...over
		};
		return { deps, calls };
	}
	it('flags idle stuck agent PRs, unflags fixed ones, and skips others', async () => {
		const f = fake();
		await runStuckPass(f.deps);
		expect(f.calls).toEqual([
			'activity 1',
			'ensure',
			'label 1',
			'record 1 sha1 conflict',
			'comment 1 Stuck: no commit or comment for 30 minutes at `sha1`, and it cannot merge:',
			'activity 2',
			'unlabel 2',
			'activity 4'
		]);
	});
	it('skips PRs this run merged, and carries on past a failing PR', async () => {
		const f = fake({
			getPr: async (n) => {
				if (n === 2) throw new Error('500');
				return { headSha: `sha${n}`, mergeableState: 'dirty', draft: false };
			}
		});
		await runStuckPass(f.deps, [1]);
		expect(f.calls).toEqual(['activity 4']);
	});
	it('marks a conflict only in baseline PNGs refreshable (#1189)', async () => {
		const png = 'tools/visual/baselines/linux/city-street.png';
		const bodies: string[] = [];
		const keys: string[] = [];
		const f = fake({
			getPr: async (n) => ({ headSha: `abc000${n}`, mergeableState: 'dirty', draft: false }),
			comment: async (_n, body) => void bodies.push(body),
			recordStuck: async (_n, key) => void keys.push(key),
			clashPaths: async (sha) =>
				sha === 'abc0001'
					? { pr: [png, 'src/a.ts'], main: [png, 'src/b.ts'] }
					: { pr: [png, 'src/a.ts'], main: [png, 'src/a.ts'] }
		});
		await runStuckPass(f.deps);
		expect(bodies[0]).toContain('npm run pr:refresh');
		// The key the sweep reads back goes to the status comment (#1414).
		expect(keys[0]).toBe('abc0001 conflict');
	});
	it('leaves the plain conflict line when a code file clashes or the check fails', async () => {
		const bodies: string[] = [];
		const f = fake({
			comment: async (_n, body) => void bodies.push(body),
			clashPaths: async () => {
				throw new Error('500');
			}
		});
		await runStuckPass(f.deps);
		expect(bodies[0]).toContain('**conflict**: the branch conflicts with `main`.');
		expect(bodies[0]).not.toContain('pr:refresh');
	});
});

describe('agent comments under David’s name (#1064)', () => {
	const NOW = new Date('2026-12-14T12:00:00Z');
	let cid = 1000;
	const c = (over: Partial<RecentComment> = {}): RecentComment => {
		const id = cid++;
		return {
			id,
			issue: 7,
			userId: DAVID_ID,
			body: 'Refreshed.',
			viaApp: null,
			createdAt: '2026-12-14T11:00:00Z',
			url: `https://github.com/baldie/Robotech/issues/7#issuecomment-${id}`,
			...over
		};
	};

	it('flags a comment posted through the claude app without the footer', () => {
		const hit = c({ viaApp: 'claude' });
		expect(unsignedAgentComments([hit], NOW)).toEqual([hit]);
	});

	it.each(AGENT_MARKERS.filter((m) => !m.includes('cloud builder')).map((m) => [m] as const))(
		'flags a hand-looking comment carrying %j',
		(marker) => {
			const hit = c({ body: `done\n${marker} 12` });
			expect(unsignedAgentComments([hit], NOW)).toEqual([hit]);
		}
	);

	it('skips a comment signed with the cloud footer, however it was posted', () => {
		const signed = [
			c({ viaApp: 'claude', body: `Refreshed.\n\n${CLOUD_FOOTER}` }),
			c({ body: `<!-- claim: tower-cloud run=x -->\n\n${CLOUD_FOOTER}` })
		];
		expect(unsignedAgentComments(signed, NOW)).toEqual([]);
	});

	it('skips a comment signed with any agent’s #1064 footer (#1223)', () => {
		const nightly = '— posted by Tower’s nightly pipeline review (shows as baldie: #1064)';
		const signed = [
			c({ viaApp: 'claude', body: `PR #1163 report.\n\n${nightly}` }),
			c({ viaApp: 'claude', body: 'Closes #9\n- posted by Lark (shows as baldie: #1064)' })
		];
		expect(unsignedAgentComments(signed, NOW)).toEqual([]);
		const quoted = c({ viaApp: 'claude', body: `As it said: ${nightly}` });
		expect(unsignedAgentComments([quoted], NOW)).toEqual([quoted]);
	});

	it('skips David’s own words, other authors, old comments and ones before the rule', () => {
		const skipped = [
			c({ body: 'A\nlooks right' }),
			c({ userId: 12345, viaApp: 'claude', body: '<!-- claim: x -->' }),
			c({ viaApp: 'claude', createdAt: '2026-12-13T11:59:00Z' }),
			c({ viaApp: 'claude', createdAt: '2026-12-12T23:00:00Z' })
		];
		expect(unsignedAgentComments(skipped, NOW)).toEqual([]);
		expect(
			unsignedAgentComments(
				[c({ viaApp: 'claude', createdAt: '2026-12-12T23:00:00Z' })],
				new Date('2026-12-13T01:00:00Z')
			)
		).toEqual([]);
		expect(Date.parse(FOOTER_RULE_SINCE)).not.toBeNaN();
	});

	it('the note names the comment, carries its id and the footer to use', () => {
		const hit = c({ id: 77, viaApp: 'claude' });
		const note = asDavidNote(hit);
		expect(notedIds([{ body: note }])).toEqual([77]);
		expect(note).toContain(hit.url);
		expect(note).toContain(CLOUD_FOOTER);
		expect(note).toContain('`claude` app');
	});

	const deps = (comments: RecentComment[], existing: Record<number, string[]> = {}) => {
		const calls: string[] = [];
		const d: AsDavidDeps = {
			now: () => NOW,
			log: () => {},
			recentComments: async () => comments,
			issueComments: async (n) => (existing[n] ?? []).map((body) => ({ body })),
			ensureLabel: async () => {
				calls.push('ensure');
			},
			addLabel: async (n) => {
				calls.push(`label #${n}`);
			},
			comment: async (n, body) => {
				calls.push(`comment #${n} ${notedIds([{ body }]).join(',')}`);
			}
		};
		return { d, calls };
	};

	it('labels and notes each unsigned comment once', async () => {
		const a = c({ id: 5, issue: 3, viaApp: 'claude' });
		const b = c({ id: 6, issue: 4, body: 'PR #9 refreshed' });
		const signed = c({ id: 8, issue: 4, viaApp: 'claude', body: `ok\n${CLOUD_FOOTER}` });
		const { d, calls } = deps([b, signed, a]);
		expect(await runAsDavidPass(d)).toEqual([5, 6]);
		expect(calls).toEqual(['ensure', 'label #3', 'comment #3 5', 'label #4', 'comment #4 6']);
	});

	it('does not note a comment twice', async () => {
		const a = c({ id: 5, issue: 3, viaApp: 'claude' });
		const { d, calls } = deps([a], { 3: [asDavidNote(a)] });
		expect(await runAsDavidPass(d)).toEqual([]);
		expect(calls).toEqual([]);
	});

	it('a failure on one issue does not stop the next', async () => {
		const a = c({ id: 5, issue: 3, viaApp: 'claude' });
		const b = c({ id: 6, issue: 4, viaApp: 'claude' });
		const { d } = deps([a, b]);
		d.issueComments = async (n) => {
			if (n === 3) throw new Error('boom');
			return [];
		};
		expect(await runAsDavidPass(d)).toEqual([6]);
	});
});

// --- The review gate (#1424) -----------------------------------------------

describe('the review gate in decide (#1424)', () => {
	const base = (review?: ReviewGate) => ({
		mergeableState: 'clean',
		headSha: 'abc',
		checkedSha: 'abc',
		runs: GREEN(),
		deploys: 0,
		...(review ? { review } : {})
	});
	const gate = (state: ReviewGate['state'], needed = true): ReviewGate => ({
		needed,
		why: needed ? ['built by Sonnet tier'] : [],
		state
	});

	it('merges a PR that needs no review as today', () => {
		expect(decide(base(gate(null, false))).merge).toBe(true);
	});

	it('merges a PR that needs review once the review passed on its head', () => {
		const v = decide(base(gate('passed')));
		expect(v.merge).toBe(true);
		expect(v.reason).toMatch(/review passed/);
	});

	it('holds a PR waiting on review, under way, or with changes requested, without stopping the run', () => {
		for (const [state, why] of [
			['none', /waiting for review/],
			['pending', /review under way/],
			['changes', /requested changes/]
		] as const) {
			const v = decide(base(gate(state)));
			expect(v).toMatchObject({ merge: false });
			expect(v.reason).toMatch(why);
			expect('stop' in v && v.stop).toBeFalsy();
		}
	});

	it('fails closed when the statuses could not be read', () => {
		expect(decide(base(gate(null))).merge).toBe(false);
	});

	it('is not a stuck cause: waiting on review never labels a PR stuck', () => {
		expect(stuckCauses('clean', GREEN())).toEqual([]);
	});
});

describe('runSweep with the review gate (#1424)', () => {
	const status = (over: Partial<ReviewStatus>): ReviewStatus => ({
		id: 1,
		sha: 'sha1',
		context: 'review',
		state: 'success',
		creator: 'baldie',
		...over
	});
	function setup(
		body: string,
		statuses: (sha: string) => ReviewStatus[],
		files: string[] = ['tools/x.ts']
	) {
		const merges: number[] = [];
		const lines: string[] = [];
		const deps: SweepDeps = {
			repo: REPO,
			now: () => new Date('2026-07-15T20:00:00Z'),
			sleep: async () => {},
			log: (l) => void lines.push(l),
			listOpenPrs: async () => [pr(1, { headRef: 'issue-1', body })],
			getPr: async () => ({ headSha: 'sha1', mergeableState: 'clean', draft: false }),
			checkRuns: async () => GREEN(),
			mainCommits: async () => ({ headSha: 'm0', commits: [] }),
			merge: async (n) => void merges.push(n),
			prFiles: async () => files,
			reviewStatuses: async (sha) => statuses(sha),
			issueLabels: async () => ['task']
		};
		return { deps, merges, lines };
	}
	const SONNET = 'Closes #1\n\nBuilt by: Claude Sonnet 5.5 (Sonnet tier)';
	const OPUS = 'Closes #1\n\nBuilt by: Claude Opus 5.5 (Opus tier)';
	const FRONTIER = 'Closes #1\n\nBuilt by: Gemini Neon (Frontier tier)';

	it('merges an Opus or equivalent frontier PR that leaves src/core alone with no review', async () => {
		const { deps, merges } = setup(OPUS, () => []);
		expect(await runSweep(deps)).toEqual([1]);
		expect(merges).toEqual([1]);
		const f = setup(FRONTIER, () => []);
		expect(await runSweep(f.deps)).toEqual([1]);
		expect(f.merges).toEqual([1]);
	});

	it('holds a Sonnet PR with no review and logs why', async () => {
		const { deps, merges, lines } = setup(SONNET, () => []);
		expect(await runSweep(deps)).toEqual([]);
		expect(merges).toEqual([]);
		expect(lines.join('\n')).toMatch(/#1: skip, waiting for review \(built by Sonnet tier\)/);
	});

	it('merges it once a trusted review passed on the head commit', async () => {
		const { deps } = setup(SONNET, (sha) => [status({ sha })]);
		expect(await runSweep(deps)).toEqual([1]);
	});

	it('a review that passed on an older head is not enough', async () => {
		const { deps } = setup(SONNET, () => [status({ sha: 'older' })]);
		expect(await runSweep(deps)).toEqual([]);
	});

	it('holds a PR whose review requested changes', async () => {
		const { deps, lines } = setup(SONNET, (sha) => [
			status({ id: 1, sha }),
			status({ id: 2, sha, state: 'failure' })
		]);
		expect(await runSweep(deps)).toEqual([]);
		expect(lines.join('\n')).toMatch(/requested changes/);
	});

	it('holds an Opus PR that touches src/core until it is reviewed', async () => {
		const files = ['src/core/run.ts'];
		expect(await runSweep(setup(OPUS, () => [], files).deps)).toEqual([]);
		expect(await runSweep(setup(OPUS, (sha) => [status({ sha })], files).deps)).toEqual([1]);
	});

	it('fails closed when it cannot read the statuses or the file list', async () => {
		const a = setup(SONNET, () => {
			throw new Error('403');
		});
		expect(await runSweep(a.deps)).toEqual([]);
		expect(a.lines.join('\n')).toMatch(/review gate read failed, 403/);
		const b = setup(OPUS, () => []);
		b.deps.prFiles = async () => {
			throw new Error('500');
		};
		expect(await runSweep(b.deps)).toEqual([]);
	});
});

describe('readReviewGate', () => {
	it('reads no statuses for a PR that needs no review', async () => {
		let read = false;
		const g = await readReviewGate(
			{
				prFiles: async () => ['docs/x.md'],
				reviewStatuses: async () => {
					read = true;
					return [];
				}
			},
			{ number: 5, headRef: 'issue-5', body: 'Built by: Claude Opus 5.5 (Opus tier)' },
			'h'
		);
		expect(g).toMatchObject({ needed: false });
		expect(read).toBe(false);
	});
});

describe('readReviewGate carrying a Pass (#2438)', () => {
	const sonnet = {
		number: 7,
		headRef: 'issue-7',
		body: 'Built by: Claude Sonnet 5.5 (Sonnet tier)'
	};
	const PATCH = '@@ -1 +1,2 @@\n a\n+b';
	const files = [{ filename: 'src/a.ts', status: 'modified', blobSha: 'x', patch: PATCH }];
	const passed: ReviewStatus = {
		id: 1,
		sha: 'passed',
		context: 'review',
		state: 'success',
		creator: 'robotech-runner[bot]',
		targetUrl: 'https://example.test/c'
	};
	function setup(message: string, fail = false) {
		const written: { sha: string; description: string; targetUrl: string | null }[] = [];
		const deps = {
			prFiles: async () => ['src/a.ts'],
			reviewStatuses: async (sha: string) => (sha === 'passed' ? [passed] : []),
			carry: {
				reads: {
					commit: async (sha: string) => ({ sha, parents: ['passed', 'abc1234'], message }),
					inMain: async (sha: string) => sha === 'abc1234',
					prDiff: async () => ({ complete: true, files })
				},
				async setReviewStatus(st: { sha: string; description: string; targetUrl: string | null }) {
					if (fail) throw new Error('403');
					written.push(st);
				}
			}
		};
		return { deps, written };
	}

	it('writes the carried Pass on the head, naming the passed sha, and passes', async () => {
		const { deps, written } = setup('Merge main (abc1234) into issue-7 (pr:refresh, #1189)');
		const g = await readReviewGate(deps, sonnet, 'head');
		expect(g).toMatchObject({ needed: true, state: 'passed' });
		expect(written).toEqual([
			{
				sha: 'head',
				state: 'success',
				context: 'review',
				description: 'Pass carried from passed: 1 main-only merge, same diff (#2438)',
				targetUrl: 'https://example.test/c'
			}
		]);
	});

	it('a merge the refresh did not make waits for review and writes nothing', async () => {
		const { deps, written } = setup('Merge main into issue-7: fix the clash');
		const g = await readReviewGate(deps, sonnet, 'head');
		expect(g).toMatchObject({
			state: 'none',
			carry: 'no carry: head is a merge the refresh did not make'
		});
		expect(written).toEqual([]);
	});

	it('a carried status it cannot write holds the PR', async () => {
		const { deps } = setup('Merge main (abc1234) into issue-7 (pr:refresh, #1189)', true);
		const g = await readReviewGate(deps, sonnet, 'head');
		expect(g).toMatchObject({ state: 'none', carry: 'carry not written, 403' });
	});

	it('without carry reads, a head with no review waits as before', async () => {
		const { deps } = setup('Merge main (abc1234) into issue-7 (pr:refresh, #1189)');
		const g = await readReviewGate(
			{ prFiles: deps.prFiles, reviewStatuses: deps.reviewStatuses },
			sonnet,
			'head'
		);
		expect(g).toMatchObject({ state: 'none' });
		expect(g.carry).toBeUndefined();
	});
});

describe('runSweep with the shot rule (#1444)', () => {
	const SHOT =
		'https://raw.githubusercontent.com/baldie/Robotech/decision-media/shots/2026-12-15/a.png';
	const OPUS = 'Built by: Claude Opus 5.5 (Opus tier)';
	function setup(
		body: string,
		labels: Record<number, string[]>,
		comments: { body: string }[] = []
	) {
		const merges: number[] = [];
		const lines: string[] = [];
		const posted: [number, string][] = [];
		const deps: SweepDeps = {
			repo: REPO,
			now: () => new Date('2026-07-15T20:00:00Z'),
			sleep: async () => {},
			log: (l) => void lines.push(l),
			listOpenPrs: async () => [pr(1, { headRef: 'issue-12', body })],
			getPr: async () => ({ headSha: 'sha1', mergeableState: 'clean', draft: false }),
			checkRuns: async () => GREEN(),
			mainCommits: async () => ({ headSha: 'm0', commits: [] }),
			merge: async (n) => void merges.push(n),
			prFiles: async () => ['tools/x.ts'],
			reviewStatuses: async () => [],
			issueLabels: async (n) => labels[n] ?? [],
			issueComments: async () => comments,
			comment: async (n, b) => void posted.push([n, b])
		};
		return { deps, merges, lines, posted };
	}

	it('merges a bug PR with a shot URL', async () => {
		const f = setup(`Closes #12\n\n![after](${SHOT})\n\n${OPUS}`, { 12: ['bug', 'high'] });
		expect(await runSweep(f.deps)).toEqual([1]);
		expect(f.posted).toEqual([]);
	});

	it('merges a bug PR with a No shot: line', async () => {
		const f = setup(`Closes #12\n\nNo shot: enemy design\n\n${OPUS}`, { 12: ['bug'] });
		expect(await runSweep(f.deps)).toEqual([1]);
	});

	it('holds a bug PR with neither, comments once, and never labels it stuck', async () => {
		const f = setup(`Closes #12\n\n${OPUS}`, { 12: ['bug'] });
		expect(await runSweep(f.deps)).toEqual([]);
		expect(f.posted).toHaveLength(1);
		expect(f.posted[0]![0]).toBe(1);
		expect(f.posted[0]![1]).toMatch(/No shot:/);
		expect(f.lines.join('\n')).toMatch(/#1: skip, .*shot/);
		const again = setup(`Closes #12\n\n${OPUS}`, { 12: ['bug'] }, [{ body: f.posted[0]![1] }]);
		expect(await runSweep(again.deps)).toEqual([]);
		expect(again.posted).toEqual([]);
	});

	it('merges a PR that closes a non-bug issue without shots', async () => {
		const f = setup(`Closes #12\n\n${OPUS}`, { 12: ['task'] });
		expect(await runSweep(f.deps)).toEqual([1]);
		expect(f.posted).toEqual([]);
	});

	it('fails closed, without a comment, when it cannot read the issue labels', async () => {
		const f = setup(`Closes #12\n\n${OPUS}`, {});
		f.deps.issueLabels = async () => {
			throw new Error('502');
		};
		expect(await runSweep(f.deps)).toEqual([]);
		expect(f.posted).toEqual([]);
		expect(f.lines.join('\n')).toMatch(/502/);
	});
});

// --- Holding merges on a red main (#1678) ----------------------------------

describe('mainState (#1678)', () => {
	it('is red when the newest completed ci on main’s head failed', () => {
		const s = mainState('m0', [run('ci', 'failure'), run('ci', null, 'in_progress')]);
		expect(s).toMatchObject({ red: true, green: false, ci: 'in_progress' });
	});
	it('counts a cancelled run as not red (#1443), and not green either', () => {
		expect(mainState('m0', [run('ci', 'failure'), run('ci', 'cancelled')])).toMatchObject({
			red: false,
			green: false,
			ci: 'cancelled'
		});
	});
	it('is green only when the latest ci finished success', () => {
		expect(mainState('m0', [run('ci', 'failure'), run('ci', 'success')])).toMatchObject({
			red: false,
			green: true
		});
		expect(mainState('m0', [])).toMatchObject({ red: false, green: false, ci: 'none' });
	});
});

describe('fixesMain (#1678)', () => {
	it('passes a fix-main-* branch or a body that closes the red bug', () => {
		expect(fixesMain(pr(1, { headRef: 'fix-main-bytes' }), [1670], REPO)).toBe(true);
		expect(fixesMain(pr(1, { headRef: 'issue-1673', body: 'Closes #1670' }), [1670], REPO)).toBe(
			true
		);
		expect(fixesMain(pr(1, { headRef: 'issue-1673', body: 'Closes #1669' }), [1670], REPO)).toBe(
			false
		);
		expect(fixesMain(pr(1, { headRef: 'issue-1673', body: '`Closes #1670`' }), [1670], REPO)).toBe(
			false
		);
	});
});

describe('runSweep on a red or untested main (#1678)', () => {
	const bug = { number: 1670, body: '<!-- red-ci-test: x -->' };
	function setup(o: {
		mainRuns: CheckRun[];
		prs: OpenPr[];
		/** PR head -> the main heads it contains. */
		contains?: Record<string, string[]>;
		bugs?: { number: number; body: string }[];
		mainHead?: () => Promise<string>;
	}) {
		const merges: number[] = [];
		const lines: string[] = [];
		let head = 'm0';
		const deps: SweepDeps = {
			repo: REPO,
			now: () => new Date('2026-07-15T20:00:00Z'),
			sleep: async () => {},
			log: (l) => void lines.push(l),
			listOpenPrs: async () => o.prs,
			getPr: async (n) => ({ headSha: `sha${n}`, mergeableState: 'clean', draft: false }),
			checkRuns: async (sha) => (sha.startsWith('m') ? (sha === 'm0' ? o.mainRuns : []) : GREEN()),
			mainCommits: async () => ({ headSha: 'm0', commits: chain(['2026-07-15T19:00:00Z']) }),
			merge: async (n) => {
				merges.push(n);
				head = `m${merges.length}`;
			},
			prFiles: async () => ['src/render/x.ts'],
			reviewStatuses: async () => [],
			mainHead: o.mainHead ?? (async () => head),
			containsMain: async (sha, main) => (o.contains?.[sha] ?? []).includes(main),
			openRedBugs: async () => o.bugs ?? [],
			issueLabels: async () => ['bug', 'high']
		};
		return { deps, merges, lines };
	}
	const OPUS = 'Built by: Opus 5.5 (Opus tier)';
	const p = (n: number, over: Partial<OpenPr> = {}) =>
		pr(n, { headRef: `issue-${n}`, body: OPUS, ...over });

	it('merges nothing while main is red, and says which bug it waits on', async () => {
		const f = setup({ mainRuns: [run('ci', 'failure')], prs: [p(1), p(2)], bugs: [bug] });
		expect(await runSweep(f.deps)).toEqual([]);
		expect(f.lines).toContain('#1: skip, main red (#1670)');
		expect(f.lines).toContain('#2: skip, main red (#1670)');
	});
	it('still merges the fix while main is red: a fix-main-* branch or a PR closing the bug', async () => {
		const a = setup({
			mainRuns: [run('ci', 'failure')],
			prs: [p(1), p(2, { headRef: 'fix-main-bytes' })],
			bugs: [bug]
		});
		expect(await runSweep(a.deps)).toEqual([2]);
		const b = setup({
			mainRuns: [run('ci', 'failure')],
			prs: [p(1), p(3, { body: `${OPUS}\n\nCloses #1670\n\nNo shot: tooling` })],
			bugs: [bug]
		});
		expect(await runSweep(b.deps)).toEqual([3]);
	});
	it('merges one fix at most while main is red, even with two', async () => {
		const f = setup({
			mainRuns: [run('ci', 'failure')],
			prs: [p(1, { headRef: 'fix-main-a' }), p(2, { headRef: 'fix-main-b' })],
			bugs: [bug]
		});
		expect(await runSweep(f.deps)).toEqual([1]);
	});
	it('holds on a red main before the bug is filed, naming no bug', async () => {
		const f = setup({ mainRuns: [run('ci', 'failure')], prs: [p(1)] });
		expect(await runSweep(f.deps)).toEqual([]);
		expect(f.lines).toContain('#1: skip, main red');
	});
	it('does not hold for a cancelled main run', async () => {
		const f = setup({
			mainRuns: [run('ci', 'failure'), run('ci', 'cancelled')],
			prs: [p(1)],
			contains: { sha1: ['m0'] }
		});
		expect(await runSweep(f.deps)).toEqual([1]);
	});
	it('merges at most one stale-base PR per green main, and up-to-date PRs at once', async () => {
		const f = setup({
			mainRuns: [run('ci', 'success')],
			prs: [p(1), p(2), p(3)],
			// #3 already holds main as it will be after #1 merges.
			contains: { sha3: ['m1'] }
		});
		expect(await runSweep(f.deps)).toEqual([1, 3]);
		expect(
			f.lines.some((l) => /^#2: skip, untested combination: waits on main ci at m1/.test(l))
		).toBe(true);
	});
	it('merges no stale-base PR while main’s ci on the last merge still runs', async () => {
		const f = setup({
			mainRuns: [run('ci', null, 'in_progress')],
			prs: [p(1), p(2)],
			contains: { sha2: ['m0'] }
		});
		expect(await runSweep(f.deps)).toEqual([2]);
		expect(f.lines).toContain(
			'#1: skip, untested combination: waits on main ci at m0 (in_progress)'
		);
	});
	it('reads a failed containment check as stale', async () => {
		const f = setup({ mainRuns: [run('ci', null, 'in_progress')], prs: [p(1)] });
		f.deps.containsMain = async () => {
			throw new Error('500');
		};
		expect(await runSweep(f.deps)).toEqual([]);
	});
	it('merges nothing when it cannot read main', async () => {
		const f = setup({
			mainRuns: [],
			prs: [p(1)],
			mainHead: async () => {
				throw new Error('502');
			}
		});
		expect(await runSweep(f.deps)).toEqual([]);
		expect(f.lines.some((l) => l.startsWith('could not read main'))).toBe(true);
	});
});

describe('runStuckPass on a red main (#1678)', () => {
	function fake(redMainBug: StuckDeps['redMainBug'], state = 'clean') {
		const calls: string[] = [];
		const deps: StuckDeps = {
			repo: REPO,
			now: () => NOW,
			log: (l) => void calls.push(l),
			listOpenPrs: async () => [pr(1, { headRef: 'issue-1' })],
			getPr: async () => ({ headSha: 'sha1', mergeableState: state, draft: false }),
			checkRuns: async () => [red('ci', 5), run('visual', 'success')],
			prActivity: async () => idle(),
			ensureLabel: async () => {},
			addLabel: async (n) => void calls.push(`label ${n}`),
			removeLabel: async () => {},
			comment: async () => {},
			recordStuck: async () => {},
			...(redMainBug ? { redMainBug } : {})
		};
		return { deps, calls };
	}
	it('labels no PR whose only failures are the tests main fails', async () => {
		const f = fake(async () => 1670);
		await runStuckPass(f.deps);
		expect(f.calls).toEqual(['#1: not stuck, red main: waits on #1670']);
	});
	it('still labels a PR with failures of its own, or a conflict too', async () => {
		const own = fake(async () => null);
		await runStuckPass(own.deps);
		expect(own.calls).toContain('label 1');
		const dirty = fake(async () => 1670, 'dirty');
		await runStuckPass(dirty.deps);
		expect(dirty.calls).toContain('label 1');
	});
	it('labels as before when the red-main read fails', async () => {
		const f = fake(async () => {
			throw new Error('log 500');
		});
		await runStuckPass(f.deps);
		expect(f.calls).toContain('label 1');
	});
});

describe('merge batches (#1776)', () => {
	const OPUS = 'Built by: Opus 5.5 (Opus tier)';
	const p = (n: number, over: Partial<OpenPr> = {}) =>
		pr(n, { headRef: `issue-${n}`, body: OPUS, ...over });
	const RED = (): CheckRun[] => [
		{ ...run('ci', 'failure'), detailsUrl: 'https://github.com/x/actions/runs/77/job/1' },
		run('visual', 'success')
	];

	/** A small GitHub: open PRs, main, batch PRs and their checks, comments. */
	function world(o: {
		prs: OpenPr[];
		conflicts?: number[];
		mainRuns?: CheckRun[];
		cap?: number;
		/** Changed paths by PR; the rest change `tools/x.ts` (not pipeline-only). */
		files?: Record<number, string[]>;
	}) {
		let prs = [...o.prs];
		let head = 'm0';
		let clock = Date.parse('2026-07-15T20:00:00Z');
		const mainRuns: Record<string, CheckRun[]> = { m0: o.mainRuns ?? GREEN() };
		const batchRuns: Record<string, CheckRun[]> = {};
		const open: BatchPr[] = [];
		const branches = new Map<string, string[]>();
		const merges: [number, string][] = [];
		const comments: Record<number, string[]> = {};
		const closed: { number: number; why: string }[] = [];
		const lines: string[] = [];
		const bodies: string[] = [];
		let nextPr = 900;
		const batch: BatchDeps = {
			...(o.cap ? { cap: o.cap } : {}),
			openBatches: async () => [...open],
			createBranch: async (ref, sha) => void branches.set(ref, [sha]),
			mergeInto: async (ref, sha) => {
				const n = Number(sha.replace('sha', ''));
				if (o.conflicts?.includes(n)) return 'conflict';
				branches.get(ref)!.push(sha);
				return 'merged';
			},
			deleteBranch: async (ref) => void branches.delete(ref),
			openPr: async (ref, _title, body) => {
				const number = nextPr++;
				bodies.push(body);
				open.push({
					number,
					ref,
					headSha: `b${number}`,
					createdAt: new Date(clock).toISOString(),
					state: parseBatchState(body)
				});
				return number;
			},
			closeBatch: async (n, ref, why) => {
				open.splice(
					open.findIndex((b) => b.number === n),
					1
				);
				branches.delete(ref);
				closed.push({ number: n, why });
			},
			culpritMarks: async (n) => culpritShas((comments[n] ?? []).map((body) => ({ body }))),
			comment: async (n, body) => void (comments[n] ??= []).push(body),
			treeOf: async (sha) => (sha === head || sha.startsWith('b') ? 'tree' : 'other')
		};
		const deps: SweepDeps = {
			repo: REPO,
			now: () => new Date(clock),
			sleep: async () => {},
			log: (l) => void lines.push(l),
			listOpenPrs: async () => prs,
			getPr: async (n) => ({ headSha: `sha${n}`, mergeableState: 'clean', draft: false }),
			checkRuns: async (sha) =>
				sha.startsWith('m')
					? (mainRuns[sha] ?? [])
					: sha.startsWith('b')
						? (batchRuns[sha] ?? [])
						: GREEN(),
			mainCommits: async () => ({ headSha: 'm0', commits: chain(['2026-07-15T19:00:00Z']) }),
			merge: async (n, sha) => {
				merges.push([n, sha]);
				prs = prs.filter((x) => x.number !== n);
				head = `m${merges.length}`;
			},
			prFiles: async (n) => o.files?.[n] ?? ['tools/x.ts'],
			reviewStatuses: async () => [],
			issueLabels: async () => [],
			mainHead: async () => head,
			containsMain: async () => false,
			openRedBugs: async () => [],
			batch
		};
		return {
			deps,
			merges,
			comments,
			closed,
			lines,
			open,
			bodies,
			branches,
			/** The open batch's members, in order. */
			members: () => open[0]?.state?.members.map((m) => m.number) ?? [],
			suspects: () => open[0]?.state?.suspects ?? [],
			setBatch: (runs: CheckRun[]) => void (batchRuns[open[0]!.headSha] = runs),
			setMain: (sha: string, runs: CheckRun[]) => void (mainRuns[sha] = runs),
			moveMain: (sha: string) => void (head = sha),
			tick: (ms: number) => void (clock += ms)
		};
	}

	it('all pass: builds one batch of the ready PRs, then merges them all once its ci and visual are green', async () => {
		const w = world({ prs: [p(1), p(2), p(3)] });
		expect(await runSweep(w.deps)).toEqual([]);
		expect(w.members()).toEqual([1, 2, 3]);
		expect(w.open[0]!.ref).toBe('batch/m0-1-2-3');
		expect(w.open[0]!.state!.base).toBe('m0');
		expect(w.branches.get('batch/m0-1-2-3')).toEqual(['m0', 'sha1', 'sha2', 'sha3']);
		expect(w.lines).toContain('batch #900: opened on main m0 with #1, #2, #3');

		// Still running: nothing merges, nothing else is built.
		w.setBatch([run('ci', null, 'in_progress'), run('visual', 'success')]);
		expect(await runSweep(w.deps)).toEqual([]);
		expect(w.lines.at(-1)).toBe('batch #900: waits, ci in_progress');
		expect(w.open).toHaveLength(1);

		w.setBatch(GREEN());
		expect(await runSweep(w.deps)).toEqual([1, 2, 3]);
		expect(w.merges).toEqual([
			[1, 'sha1'],
			[2, 'sha2'],
			[3, 'sha3']
		]);
		// No wait on main's push ci for the merges in between: main is the tested tree.
		expect(w.lines.some((l) => l.includes('waits on main ci'))).toBe(false);
		expect(w.lines).toContain('main m3 is the tree batch #900 tested');
		expect(w.closed).toEqual([
			{ number: 900, why: 'Closed: ci and visual green; merged #1, #2, #3.' }
		]);
		expect(w.open).toEqual([]);
	});

	it("carries each member's own TDD gate lines into the batch body (#1912)", async () => {
		const w = world({
			prs: [
				p(1, { body: `${OPUS}\n\nNo new behaviour: a restructure\nLate test: x: found late` }),
				p(2),
				p(3, { body: `${OPUS}\nLate test: adds a negative: found while writing the sum` })
			]
		});
		await runSweep(w.deps);
		expect(w.members()).toEqual([1, 2, 3]);
		expect(parseMemberTdd(w.bodies[0]!)).toEqual({
			1: ['No new behaviour: a restructure', 'Late test: x: found late'],
			3: ['Late test: adds a negative: found while writing the sum']
		});
	});

	it('caps a batch at 4, in queue order; the rest wait for the next round', async () => {
		const w = world({ prs: [p(6), p(2), p(5), p(1), p(4), p(3)] });
		await runSweep(w.deps);
		expect(w.members()).toEqual([1, 2, 3, 4]);
	});

	it('one conflicts: it drops out of the combination and waits, the rest are tested', async () => {
		const w = world({ prs: [p(1), p(2), p(3)], conflicts: [2] });
		await runSweep(w.deps);
		expect(w.members()).toEqual([1, 3]);
		expect(w.lines).toContain('#2: conflicts in the combination; waits for the next round');
		expect(w.branches.get(w.open[0]!.ref)).toEqual(['m0', 'sha1', 'sha3']);
		w.setBatch(GREEN());
		expect(await runSweep(w.deps)).toEqual([1, 3]);
	});

	describe('refilling a batch after a clash (#3888)', () => {
		/** Records each PR the sweep reads and each file list it asks for. */
		function reads(w: ReturnType<typeof world>) {
			const read: number[] = [];
			const files: number[] = [];
			const { getPr, prFiles } = w.deps;
			w.deps.getPr = (n) => (read.push(n), getPr(n));
			w.deps.prFiles = (n) => (files.push(n), prFiles!(n));
			return { read, files };
		}

		it('five ready, the second clashes: the batch opens with the 1st, 3rd, 4th and 5th', async () => {
			const late = `${OPUS}\nLate test: x: found late`;
			const w = world({ prs: [p(1), p(2), p(3), p(4), p(5, { body: late })], conflicts: [2] });
			await runSweep(w.deps);
			expect(w.members()).toEqual([1, 3, 4, 5]);
			expect(w.branches.get(w.open[0]!.ref)).toEqual(['m0', 'sha1', 'sha3', 'sha4', 'sha5']);
			expect(w.lines).toContain('#2: conflicts in the combination; waits for the next round');
			expect(w.lines).toContain('#5: takes a place a clash left in the batch (#3888)');
			// A refilled member carries its TDD lines like any other (#1912).
			expect(parseMemberTdd(w.bodies[0]!)).toEqual({ 5: ['Late test: x: found late'] });
			w.setBatch(GREEN());
			expect(await runSweep(w.deps)).toEqual([1, 3, 4, 5]);
		});

		it('a spare that clashes too leaves its place to the next; reading stops once full', async () => {
			const w = world({ prs: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => p(n)), conflicts: [2, 4, 5] });
			const { read } = reads(w);
			await runSweep(w.deps);
			expect(w.members()).toEqual([1, 3, 6, 7]);
			expect(read).toEqual([1, 2, 3, 4, 5, 6, 7]);
		});

		it('opens with what fits when the spares run out', async () => {
			const w = world({ prs: [1, 2, 3, 4, 5].map((n) => p(n)), conflicts: [2, 5] });
			await runSweep(w.deps);
			expect(w.members()).toEqual([1, 3, 4]);
		});

		it('a spare passes the same gates: unreviewed, held, stuck, culprit and red ones are not added', async () => {
			const w = world({
				prs: [
					...[1, 2, 3, 4].map((n) => p(n)),
					p(5, { body: 'Built by: Sonnet 5.5 (Sonnet tier)' }),
					p(6, { labels: ['held'] }),
					p(7, { labels: ['stuck'] }),
					p(8),
					p(9),
					p(10)
				],
				conflicts: [2]
			});
			w.comments[8] = [
				culpritComment({ pr: { number: 8, sha: 'sha8' }, base: 'm0', batchPr: 9, failed: ['ci'] })
			];
			const { checkRuns } = w.deps;
			w.deps.checkRuns = async (sha) => (sha === 'sha9' ? RED() : checkRuns(sha));
			await runSweep(w.deps);
			expect(w.members()).toEqual([1, 3, 4, 10]);
		});

		it('a spare it cannot read costs the batch nothing', async () => {
			const w = world({ prs: [1, 2, 3, 4, 5].map((n) => p(n)), conflicts: [2] });
			const { getPr } = w.deps;
			w.deps.getPr = async (n) => {
				if (n === 5) throw new Error('502');
				return getPr(n);
			};
			await runSweep(w.deps);
			expect(w.members()).toEqual([1, 3, 4]);
			expect(w.lines).toContain('#5: could not refill the batch, 502');
		});

		it('no clash: reads no PR past the cap', async () => {
			const w = world({ prs: [1, 2, 3, 4, 5, 6].map((n) => p(n)) });
			const { read, files } = reads(w);
			await runSweep(w.deps);
			expect(w.members()).toEqual([1, 2, 3, 4]);
			expect(read).toEqual([1, 2, 3, 4]);
			// Each PR's files twice for a member (lane, then review gate), once past the cap (lane).
			expect(files).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 6]);
		});

		it('a batch testing suspects is not refilled', async () => {
			const conflicts: number[] = [];
			const w = world({ prs: [1, 2, 3, 4, 5, 6].map((n) => p(n)), conflicts });
			await runSweep(w.deps);
			w.setBatch(RED());
			conflicts.push(2);
			await runSweep(w.deps);
			expect(w.members()).toEqual([1]);
			expect(w.suspects()).toEqual([1, 2, 3, 4]);
		});

		it('a pipeline-lane batch is not refilled', async () => {
			const w = world({
				prs: [1, 2, 3, 4, 5, 6].map((n) => p(n)),
				files: { 6: ['tools/autonomy/merge-sweep.ts'] },
				conflicts: [6],
				mainRuns: [run('ci', null, 'in_progress')]
			});
			expect(await runSweep(w.deps)).toEqual([]);
			expect(w.bodies).toEqual([]);
			expect(w.lines).toContain('no batch: 0 PRs merged cleanly into it');
		});
	});

	it('combination red: closes it and tests the first half, then the half of what is left', async () => {
		const w = world({ prs: [p(1), p(2), p(3), p(4)] });
		await runSweep(w.deps);
		expect(w.members()).toEqual([1, 2, 3, 4]);
		w.setBatch(RED());
		expect(await runSweep(w.deps)).toEqual([]);
		expect(w.closed.at(-1)!.why).toBe('Closed: ci red; the next batch tests the first half.');
		expect(w.members()).toEqual([1, 2]);
		expect(w.suspects()).toEqual([1, 2, 3, 4]);
		expect(w.merges).toEqual([]);

		// The first half is green: it merges, and the culprit is in 3 or 4.
		w.setBatch(GREEN());
		expect(await runSweep(w.deps)).toEqual([1, 2]);
		expect(w.members()).toEqual([3]);
		expect(w.suspects()).toEqual([3, 4]);
		expect(w.open[0]!.state!.base).toBe('m2');
	});

	it('a red half narrows the suspects to that half', async () => {
		const w = world({ prs: [p(1), p(2), p(3), p(4)] });
		await runSweep(w.deps);
		w.setBatch(RED());
		await runSweep(w.deps);
		w.setBatch(RED());
		await runSweep(w.deps);
		expect(w.members()).toEqual([1]);
		expect(w.suspects()).toEqual([1, 2]);
	});

	it('culprit named: a red batch of one comments on its PR, which then stays out of batches and merges', async () => {
		const w = world({ prs: [p(1), p(2), p(3), p(4)] });
		await runSweep(w.deps); // [1,2,3,4]
		w.setBatch(RED());
		await runSweep(w.deps); // [1,2]
		w.setBatch(RED());
		await runSweep(w.deps); // [1]
		w.setBatch(RED());
		expect(await runSweep(w.deps)).toEqual([]);
		expect(w.comments[1]).toHaveLength(1);
		const note = w.comments[1]![0]!;
		expect(note.split('\n')[0]).toBe('<!-- batch-culprit: sha1 -->');
		expect(note).toContain('turns `ci` red in batch #902');
		expect(note).toContain('https://github.com/x/actions/runs/77/job/1');
		expect(w.closed.at(-1)!.why).toBe('Closed: ci red; #1 is the culprit, named on its PR.');
		// The rest start afresh without it, in a full batch.
		expect(w.members()).toEqual([2, 3, 4]);
		expect(w.suspects()).toEqual([]);
		expect(w.lines).toContain('#1: not batched, named culprit of a red merge batch');
		// Nobody else is named.
		expect(Object.keys(w.comments)).toEqual(['1']);
	});

	it('a culprit is not merged one at a time either, until its head moves', async () => {
		const w = world({ prs: [p(1)] });
		w.comments[1] = [
			culpritComment({ pr: { number: 1, sha: 'sha1' }, base: 'm0', batchPr: 9, failed: ['ci'] })
		];
		expect(await runSweep(w.deps)).toEqual([]);
		expect(w.lines).toContain('#1: skip, named culprit of a red merge batch (#1776)');
		w.comments[1] = [
			culpritComment({ pr: { number: 1, sha: 'oldsha' }, base: 'm0', batchPr: 9, failed: ['ci'] })
		];
		expect(await runSweep(w.deps)).toEqual([1]);
	});

	it('one ready PR makes no batch: it merges one at a time, as #1678 left it', async () => {
		const w = world({ prs: [p(1), p(2, { draft: true })] });
		expect(await runSweep(w.deps)).toEqual([1]);
		expect(w.open).toEqual([]);
		expect(w.branches.size).toBe(0);
	});

	it('keeps held, stuck, unreviewed and red PRs out of a batch', async () => {
		const w = world({
			prs: [
				p(1),
				p(2, { labels: ['held'] }),
				p(3, { labels: ['stuck'] }),
				p(4, { body: 'Built by: Sonnet 5.5 (Sonnet tier)' }),
				p(5)
			]
		});
		await runSweep(w.deps);
		expect(w.members()).toEqual([1, 5]);
	});

	it('skips a held, green, up-to-date PR when it is the only one ready (#3672)', async () => {
		const w = world({ prs: [p(1, { labels: ['held'] })] });
		w.deps.containsMain = async () => true;
		expect(await runSweep(w.deps)).toEqual([]);
		expect(w.merges).toEqual([]);
		expect(w.lines).toContain('#1: skip, held');
	});

	it('skips a held PR on a red main, even when it fixes main (#3672)', async () => {
		const w = world({
			prs: [p(1, { labels: ['held'] }), p(2, { headRef: 'fix-main-x', labels: ['held'] })],
			mainRuns: [run('ci', 'failure')]
		});
		w.deps.containsMain = async () => true;
		expect(await runSweep(w.deps)).toEqual([]);
		expect(w.merges).toEqual([]);
		expect(w.lines).toContain('#1: skip, held');
		expect(w.lines).toContain('#2: skip, held');
	});

	it('still merges a green, clean PR carrying stuck in the one-at-a-time loop (#3672)', async () => {
		const w = world({ prs: [p(1, { labels: ['stuck'] })] });
		w.deps.containsMain = async () => true;
		expect(await runSweep(w.deps)).toEqual([1]);
		expect(w.merges).toEqual([[1, 'sha1']]);
		expect(w.open).toEqual([]);
	});

	it('skips a PR that becomes held mid-sweep in the one-at-a-time loop and in a green batch (#3672)', async () => {
		const lone = world({ prs: [p(1)] });
		lone.deps.containsMain = async () => true;
		lone.deps.getPr = async (n) => ({
			headSha: `sha${n}`,
			mergeableState: 'clean',
			draft: false,
			labels: ['held']
		});
		expect(await runSweep(lone.deps)).toEqual([]);
		expect(lone.lines).toContain('#1: skip, held');

		const batch = world({ prs: [p(1), p(2)] });
		await runSweep(batch.deps);
		batch.setBatch(GREEN());
		batch.deps.getPr = async (n) => ({
			headSha: `sha${n}`,
			mergeableState: 'clean',
			draft: false,
			labels: n === 2 ? ['held'] : []
		});
		expect(await runSweep(batch.deps)).toEqual([1]);
		expect(batch.closed.at(-1)!.why).toContain('#2 is now held');
	});

	it('red main (#1678): closes the open batch and merges only the fix', async () => {
		const w = world({ prs: [p(1), p(2), p(3, { headRef: 'fix-main-x' })] });
		await runSweep(w.deps);
		expect(w.members()).toEqual([1, 2, 3]);
		w.setMain('m0', [run('ci', 'failure')]);
		expect(await runSweep(w.deps)).toEqual([3]);
		expect(w.closed.at(-1)!.why).toBe('Closed: main is red (#1678), the fix merges first.');
		expect(w.open).toEqual([]);
	});

	it('closes a batch whose base is no longer main’s head and builds it again on the new head', async () => {
		const w = world({ prs: [p(1), p(2)] });
		await runSweep(w.deps);
		w.moveMain('mX');
		w.setMain('mX', GREEN());
		expect(await runSweep(w.deps)).toEqual([]);
		expect(w.closed.at(-1)!.why).toBe('Closed: main moved to mX.');
		expect(w.open[0]!.ref).toBe('batch/mX-1-2');
	});

	it('a batch whose CI never started is closed after 15 min and the run merges one at a time', async () => {
		const w = world({ prs: [p(1), p(2)] });
		await runSweep(w.deps);
		w.tick(10 * 60_000);
		expect(await runSweep(w.deps)).toEqual([]);
		expect(w.lines.at(-1)).toBe('batch #900: waits, no ci check, no visual check');
		w.tick(6 * 60_000);
		expect(await runSweep(w.deps)).toEqual([1]);
		expect(w.closed.at(-1)!.why).toBe('Closed: its CI never started, so one at a time this run.');
	});

	it('a batch whose jobs run, without the final ci check yet, waits past 15 min (#2833)', async () => {
		const w = world({ prs: [p(1), p(2)] });
		await runSweep(w.deps);
		w.setBatch([run('ci fast', null, 'in_progress'), run('visual 1/3', 'success')]);
		w.tick(16 * 60_000);
		expect(await runSweep(w.deps)).toEqual([]);
		expect(w.lines.at(-1)).toBe('batch #900: waits, no ci check, no visual check');
		expect(w.closed).toEqual([]);
		w.setBatch(GREEN());
		expect(await runSweep(w.deps)).toEqual([1, 2]);
	});

	it('stops merging a green batch at a member that can no longer merge', async () => {
		const w = world({ prs: [p(1), p(2), p(3)] });
		await runSweep(w.deps);
		w.setBatch(GREEN());
		const merge = w.deps.merge;
		w.deps.merge = async (n, sha) => {
			if (n === 2) throw new Error('405 not mergeable');
			await merge(n, sha);
		};
		expect(await runSweep(w.deps)).toEqual([1]);
		expect(w.closed.at(-1)!.why).toContain('merged only #1');
		expect(w.open).toEqual([]);
	});

	it('merges nothing when it cannot read the open batches', async () => {
		const w = world({ prs: [p(1), p(2)] });
		w.deps.batch!.openBatches = async () => {
			throw new Error('502');
		};
		expect(await runSweep(w.deps)).toEqual([]);
		expect(w.lines.at(-1)).toBe('batch pass failed (502); merging nothing this run');
	});

	describe('pipeline lane (#1970, Keel H3-pipeline-lane)', () => {
		const PIPE = ['tools/autonomy/merge-sweep.ts', 'tools/autonomy/merge-sweep.test.ts'];

		it('a ready pipeline-only PR merges first and alone, before any game batch', async () => {
			const w = world({ prs: [p(1), p(2), p(3), p(4)], files: { 3: PIPE } });
			expect(await runSweep(w.deps)).toEqual([3]);
			expect(w.merges).toEqual([[3, 'sha3']]);
			expect(w.open).toEqual([]);
			expect(w.lines).toContain('#3: pipeline lane (#1970): merges first and alone');
			// The next pass batches the game PRs, without it.
			expect(await runSweep(w.deps)).toEqual([]);
			expect(w.members()).toEqual([1, 2, 4]);
		});

		it('several go in number order, one a pass; one that cannot merge now is tested as a batch of one', async () => {
			const w = world({ prs: [p(1), p(5), p(7), p(2)], files: { 5: PIPE, 7: PIPE } });
			expect(await runSweep(w.deps)).toEqual([5]);
			// Main moved to m1, whose ci has not run: #7 cannot merge untested, so
			// it is tested alone on main's head, still ahead of the game PRs.
			expect(await runSweep(w.deps)).toEqual([]);
			expect(w.members()).toEqual([7]);
			expect(w.open[0]!.state!.base).toBe('m1');
			w.setBatch(GREEN());
			expect(await runSweep(w.deps)).toEqual([7]);
			expect(w.closed.at(-1)!.why).toBe('Closed: ci and visual green; merged #7.');
			// Then the game PRs, together.
			expect(w.members()).toEqual([1, 2]);
		});

		it('never shares a batch with game PRs, and leaves a running game batch alone', async () => {
			const w = world({ prs: [p(1), p(2)] });
			await runSweep(w.deps);
			expect(w.members()).toEqual([1, 2]);
			// A pipeline PR turns ready while the game batch runs: it waits for it.
			const w2 = w;
			w2.deps.listOpenPrs = async () => [p(1), p(2), p(3)];
			w2.deps.prFiles = async (n) => (n === 3 ? PIPE : ['tools/x.ts']);
			w.setBatch([run('ci', null, 'in_progress'), run('visual', 'success')]);
			expect(await runSweep(w.deps)).toEqual([]);
			expect(w.merges).toEqual([]);
			expect(w.members()).toEqual([1, 2]);
		});

		it('the gates do not change: an unreviewed or red pipeline-only PR is not laned', async () => {
			const w = world({
				prs: [p(1), p(2), p(3, { body: 'Built by: Sonnet 5.5 (Sonnet tier)' })],
				files: { 3: PIPE }
			});
			expect(await runSweep(w.deps)).toEqual([]);
			expect(w.merges).toEqual([]);
			expect(w.members()).toEqual([1, 2]);
		});

		it('a PR whose files it cannot read is no pipeline PR', async () => {
			const w = world({ prs: [p(1), p(2), p(3)] });
			w.deps.prFiles = async (n) => {
				if (n === 3) throw new Error('502');
				return ['tools/x.ts'];
			};
			await runSweep(w.deps);
			expect(w.merges).toEqual([]);
			expect(w.members()).toEqual([1, 2]);
		});
	});

	it('never lists a batch PR as a candidate', () => {
		expect(
			candidates([p(1), pr(2, { headRef: 'batch/m0-1-3' })], REPO).map((x) => x.number)
		).toEqual([1]);
	});
});

describe('merge-batch planning (#1776)', () => {
	it('takes up to the cap of ready PRs, and none for one alone', () => {
		expect(planBatch([1, 2, 3, 4, 5], [])).toEqual([1, 2, 3, 4]);
		expect(planBatch([7], [])).toEqual([]);
		expect(planBatch([1, 2, 3], [], 2)).toEqual([1, 2]);
	});
	it('bisects the ready suspects: the first half, down to one', () => {
		expect(planBatch([1, 2, 3, 4, 5], [1, 2, 3, 4])).toEqual([1, 2]);
		expect(planBatch([3, 4, 5], [3, 4])).toEqual([3]);
		expect(planBatch([4, 5], [4])).toEqual([4]);
		expect(planBatch([5, 6], [9])).toEqual([5, 6]);
	});
	it('carries the suspects: a red batch’s members, a green one’s less what merged, none after a culprit', () => {
		const st = (members: number[], suspects: number[]) => ({
			base: 'm',
			members: members.map((number) => ({ number, sha: `s${number}` })),
			suspects
		});
		expect(nextSuspects(st([1, 2, 3, 4], []), true)).toEqual([1, 2, 3, 4]);
		expect(nextSuspects(st([1, 2], [1, 2, 3, 4]), false)).toEqual([3, 4]);
		expect(nextSuspects(st([3], [3, 4]), true)).toEqual([]);
	});
	it('round-trips its state through the PR body, and reads garbage as none', () => {
		const state = { base: 'abc1234def', members: [{ number: 5, sha: 'aa' }], suspects: [5, 6] };
		expect(parseBatchState(batchBody(state))).toEqual(state);
		expect(parseBatchState('no tag')).toBeNull();
		expect(parseBatchState('<!-- merge-batch: {"base":1} -->')).toBeNull();
	});
	it("reads a PR body's TDD gate lines, and nothing else (#1912)", () => {
		const body = [
			'Closes #1810',
			'',
			'No new behaviour: a restructure, behind the toggle',
			'  Late test: adds a negative: found while writing the sum',
			'No new behavior: US spelling counts too',
			'Late test:',
			'Mentions `No new behaviour:` in prose, not at a line start.',
			'Built by: Opus 5.5 (Opus tier)'
		].join('\n');
		expect(tddLines(body)).toEqual([
			'No new behaviour: a restructure, behind the toggle',
			'Late test: adds a negative: found while writing the sum',
			'No new behavior: US spelling counts too'
		]);
		expect(tddLines('')).toEqual([]);
	});
	it("carries each member's TDD gate lines in the body, keyed by PR, out of the gate's own reach", () => {
		const state = {
			base: 'abc1234def',
			members: [
				{ number: 5, sha: 'aa' },
				{ number: 6, sha: 'bb' }
			],
			suspects: []
		};
		const tdd = { 5: ['No new behaviour: a restructure -->}'], 6: [] };
		const body = batchBody(state, tdd);
		expect(parseBatchState(body)).toEqual(state);
		expect(parseMemberTdd(body)).toEqual({ 5: ['No new behaviour: a restructure -->}'] });
		// No line starts with the gate's words, so a gate reading the batch body
		// as one PR's never takes a member's line for the whole batch's.
		expect(tddLines(body)).toEqual([]);
		expect(parseMemberTdd(batchBody(state))).toEqual({});
		expect(parseMemberTdd('- #5 tdd: Late test: forged outside the section')).toEqual({});
	});
	it('reads its checks: pending, green, red, or only cancelled', () => {
		const checks = ['ci', 'visual'] as const;
		expect(batchOutcome([], checks)).toEqual({
			kind: 'pending',
			reason: 'no ci check, no visual check',
			noCi: true
		});
		// Any part job, even queued, means CI started (#2833); other checks do not.
		for (const name of ['ci fast', 'visual 1/3', 'visual']) {
			expect(batchOutcome([run(name, null, 'queued')], checks)).toMatchObject({ noCi: false });
		}
		expect(batchOutcome([run('cite', null, 'queued')], checks)).toMatchObject({ noCi: true });
		expect(batchOutcome(GREEN(), checks)).toEqual({ kind: 'green' });
		expect(batchOutcome([run('ci', 'failure'), run('visual', null, 'queued')], checks).kind).toBe(
			'red'
		);
		expect(batchOutcome([run('ci', 'cancelled'), run('visual', 'success')], checks)).toEqual({
			kind: 'cancelled'
		});
		expect(
			batchOutcome([run('ci', 'failure'), run('ci', 'success'), run('visual', 'success')], checks)
		).toEqual({
			kind: 'green'
		});
	});
	it('a culprit tag names only that head', () => {
		expect(
			isCulprit('abcdef1234', culpritShas([{ body: '<!-- batch-culprit: abcdef1 -->' }]))
		).toBe(true);
		expect(isCulprit('ffff', culpritShas([{ body: '<!-- batch-culprit: abcdef1 -->' }]))).toBe(
			false
		);
	});
});

describe('pipeline-only PRs (#1970)', () => {
	it('is pipeline-only when every file is under the pipeline folders', () => {
		expect(isPipelineOnly(['tools/autonomy/merge-sweep.ts'])).toBe(true);
		expect(
			isPipelineOnly([
				'tools/autonomy/merge-batch.ts',
				'tools/ci/tdd-gate.ts',
				'docs/direction/keel.md',
				'.claude/agents/keel.md'
			])
		).toBe(true);
	});

	it('anything else disqualifies it', () => {
		for (const other of [
			'src/core/loop.ts',
			'public/index.html',
			'assets/source/x.glb',
			'tools/visual/baselines/linux/a.png',
			'package.json',
			'.github/workflows/ci.yml',
			'docs/superpowers/specs/x.md',
			'tools/autonomy-evil/x.ts',
			'src/tools/autonomy/x.ts',
			'tools/autonomy'
		]) {
			expect(isPipelineOnly(['tools/autonomy/a.ts', other]), other).toBe(false);
		}
	});

	it('an empty file list is not pipeline-only', () => {
		expect(isPipelineOnly([])).toBe(false);
	});

	it('plans the lowest-numbered ready pipeline PR alone, else a batch of the game PRs', () => {
		const ready = [
			{ number: 1, pipeline: false },
			{ number: 2, pipeline: true },
			{ number: 3, pipeline: false },
			{ number: 5, pipeline: true }
		];
		expect(planLane(ready, [])).toEqual({ pipeline: 2 });
		expect(planLane([ready[0]!, ready[2]!], [])).toEqual({ batch: [1, 3] });
		// Pipeline PRs never ride in a game batch, nor in a bisect.
		expect(planLane([ready[0]!, ready[2]!], [1, 3, 5])).toEqual({ batch: [1] });
		expect(planLane([{ number: 4, pipeline: false }], [])).toEqual({ batch: [] });
	});
});

// --- Same-tree green batch/PR result for main (#3647) ------------------------

describe('same-tree green ci.yml fallback for main (#3647)', () => {
	const TREE_A = '3dc531fb8da3193f93a1cabfa8b04d29bb3872f6';
	const TREE_B = '4a8da91d43111a7cae0375afadadde474df7bcfc';
	const MAIN_SHA = '9decc92d860fd2e9d55eaca54dff53a729c4e16c';
	const BATCH_SHA = '29f63cab9f0a4abacf67642fd75a01fea6d0f4a7';
	const OPUS = 'Built by: Opus 5.5 (Opus tier)';
	const p = (n: number, over: Partial<OpenPr> = {}) =>
		pr(n, { headRef: `issue-${n}`, body: OPUS, ...over });

	const ciRun = (over: Partial<CiWorkflowRun> = {}): CiWorkflowRun => ({
		id: 52383774843,
		path: CI_WORKFLOW_PATH,
		repo: REPO,
		headRepo: REPO,
		headBranch: 'batch/796e714-3616-3622',
		headSha: BATCH_SHA,
		treeSha: TREE_A,
		status: 'completed',
		conclusion: 'success',
		createdAt: '2026-12-28T20:55:36Z',
		...over
	});
	/** Main's moves around that run: 796e714 was its head when the run started. */
	const MAIN_BEFORE = '796e714e00000000000000000000000000000000';
	const MOVES = [
		{ at: '2026-12-28T21:16:51Z', sha: MAIN_SHA },
		{ at: '2026-12-28T20:49:41Z', sha: MAIN_BEFORE },
		{ at: '2026-12-28T20:10:00Z', sha: 'older' }
	];

	/** Full (non-reduced) job list matching `.github/workflows/ci.yml` on a push to main. */
	function fullJobs(
		override?: Record<
			string,
			{
				status?: string;
				conclusion?: string | null;
				steps?: Record<string, { status?: string; conclusion?: string | null }>;
			}
		>
	): WorkflowJob[] {
		const spec: [string, string[]][] = [
			['ci', []],
			['visual', []],
			['ci fast 1/2', ['Run npm run ci:fast -- --shard 1/2']],
			['ci fast 2/2', ['Run npm run ci:fast -- --shard 2/2']],
			['ci sweep 1/3', ['Sweeps (every one)']],
			['ci sweep 2/3', ['Sweeps (every one)']],
			['ci sweep 3/3', ['Sweeps (every one)']],
			['ci assets', ['Asset pipeline (tests, bake, drift check)']],
			[
				'ci build',
				['Run npm run build', 'Run npm run credits:verify', 'First-play budget', 'Accessibility']
			],
			['visual 1/3', ['Run npm run build', 'Run npm run visual -- --shard 1/3']],
			['visual 2/3', ['Run npm run build', 'Run npm run visual -- --shard 2/3']],
			['visual 3/3', ['Run npm run build', 'Run npm run visual -- --shard 3/3']],
			['visual shadows', ['Run npm run build', 'Run npm run shadows']]
		];
		let jid = 100;
		return spec.map(([name, steps]) => {
			const ov = override?.[name];
			return {
				id: jid++,
				name,
				status: ov?.status ?? 'completed',
				conclusion: ov && 'conclusion' in ov ? ov.conclusion! : 'success',
				steps: steps.map((s) => {
					const sov = ov?.steps?.[s];
					return {
						name: s,
						status: sov?.status ?? 'completed',
						conclusion: sov && 'conclusion' in sov ? sov.conclusion! : 'success'
					};
				})
			};
		});
	}

	function setup(o: {
		mainRuns?: CheckRun[];
		prs?: OpenPr[];
		contains?: Record<string, string[]>;
		bugs?: { number: number; body: string }[];
		mainTree?: Partial<MainTreeDeps>;
		files?: Record<number, string[]>;
		batch?: BatchDeps;
	}) {
		const merges: number[] = [];
		const lines: string[] = [];
		let head = MAIN_SHA;
		let treeLookups = 0;
		let runsLookups = 0;
		let jobsLookups = 0;
		const compared: string[] = [];
		const mainTree: MainTreeDeps = {
			treeOf: async (sha) => {
				treeLookups++;
				return o.mainTree?.treeOf ? o.mainTree.treeOf(sha) : TREE_A;
			},
			recentCiRuns: async () => {
				runsLookups++;
				return o.mainTree?.recentCiRuns ? o.mainTree.recentCiRuns() : [ciRun()];
			},
			workflowJobs: async (id) => {
				jobsLookups++;
				return o.mainTree?.workflowJobs ? o.mainTree.workflowJobs(id) : fullJobs();
			},
			mainMoves: async () => (o.mainTree?.mainMoves ? o.mainTree.mainMoves() : MOVES),
			contains: async (sha, mainSha) => {
				compared.push(`${mainSha}...${sha}`);
				return o.mainTree?.contains ? o.mainTree.contains(sha, mainSha) : true;
			}
		};
		const deps: SweepDeps = {
			repo: REPO,
			now: () => new Date('2026-12-28T21:19:00Z'),
			sleep: async () => {},
			log: (l) => void lines.push(l),
			listOpenPrs: async () => o.prs ?? [p(3615)],
			getPr: async (n) => ({ headSha: `sha${n}`, mergeableState: 'clean', draft: false }),
			checkRuns: async (sha) =>
				sha === MAIN_SHA ? (o.mainRuns ?? []) : sha.startsWith('m') ? [] : GREEN(),
			mainCommits: async () => ({ headSha: MAIN_SHA, commits: [] }),
			merge: async (n) => {
				merges.push(n);
				head = `m${merges.length}`;
			},
			prFiles: async (n) => o.files?.[n] ?? ['src/render/x.ts'],
			reviewStatuses: async () => [],
			issueLabels: async () => [],
			mainHead: async () => head,
			containsMain: async (sha, main) => (o.contains?.[sha] ?? []).includes(main),
			openRedBugs: async () => o.bugs ?? [],
			mainTree,
			...(o.batch ? { batch: o.batch } : {})
		};
		return {
			deps,
			merges,
			lines,
			compared,
			counts: () => ({ treeLookups, runsLookups, jobsLookups })
		};
	}

	it('same tree green: merges one untested PR and names the relied-on run in the sweep log', async () => {
		const f = setup({ mainRuns: [], prs: [p(3615), p(3616)] });
		expect(await runSweep(f.deps)).toEqual([3615]);
		expect(f.lines.some((l) => l.includes('52383774843') && l.includes('3dc531fb'))).toBe(true);
		expect(f.lines.some((l) => l.includes('#3615: merged') && l.includes('52383774843'))).toBe(
			true
		);
		// Still at most one untested combination per run, and none on top of an untested merge.
		expect(
			f.lines.some((l) => l.startsWith('#3616: skip, untested combination: waits on main ci at m1'))
		).toBe(true);
		expect(f.counts()).toEqual({ treeLookups: 1, runsLookups: 1, jobsLookups: 1 });
	});

	it('pipeline lane also accepts a same-tree green run instead of opening a batch of one', async () => {
		let batchOpened = false;
		const f = setup({
			mainRuns: [],
			prs: [p(3615), p(3616)],
			files: { 3615: ['tools/autonomy/merge-sweep.ts'] },
			batch: {
				openBatches: async () => [],
				createBranch: async () => {
					batchOpened = true;
				},
				mergeInto: async () => 'merged',
				deleteBranch: async () => {},
				openPr: async () => {
					batchOpened = true;
					return 999;
				},
				closeBatch: async () => {},
				culpritMarks: async () => [],
				comment: async () => {}
			}
		});
		expect(await runSweep(f.deps)).toEqual([3615]);
		expect(batchOpened).toBe(false);
		expect(
			f.lines.some(
				(l) =>
					l.includes('#3615: merged') && l.includes('52383774843') && l.includes('pipeline lane')
			)
		).toBe(true);
	});

	it('different tree (and non-full hash): waits, while an exact full tree hash merges', async () => {
		expect(sameTreeCiCandidates([ciRun({ treeSha: TREE_B })], TREE_A, REPO)).toEqual([]);
		expect(sameTreeCiCandidates([ciRun({ treeSha: TREE_A.slice(0, 8) })], TREE_A, REPO)).toEqual(
			[]
		);
		expect(sameTreeCiCandidates([ciRun({ treeSha: TREE_A })], TREE_A, REPO)).toHaveLength(1);

		const wait = setup({
			mainRuns: [],
			prs: [p(3615), p(3616)],
			mainTree: { recentCiRuns: async () => [ciRun({ treeSha: TREE_B })] }
		});
		expect(await runSweep(wait.deps)).toEqual([]);
		expect(wait.lines).toContain(
			'#3615: skip, untested combination: waits on main ci at 9decc92 (none)'
		);
		// Memoized per main head within the sweep: two waiting PRs still cost only one lookup.
		expect(wait.counts()).toEqual({ treeLookups: 1, runsLookups: 1, jobsLookups: 0 });
	});

	it('same tree but failed or unfinished: waits', async () => {
		for (const bad of [
			ciRun({ conclusion: 'failure' }),
			ciRun({ conclusion: 'cancelled' }),
			ciRun({ status: 'in_progress', conclusion: null }),
			ciRun({ status: 'queued', conclusion: null })
		]) {
			const f = setup({ mainRuns: [], mainTree: { recentCiRuns: async () => [bad] } });
			expect(await runSweep(f.deps)).toEqual([]);
		}
		// Run header claims success, but visual job is not completed success.
		const redVisual = setup({
			mainRuns: [],
			mainTree: { workflowJobs: async () => fullJobs({ visual: { conclusion: 'failure' } }) }
		});
		expect(await runSweep(redVisual.deps)).toEqual([]);
		expect(
			redVisual.lines.some((l) => l.includes('ignoring same-tree ci.yml run 52383774843'))
		).toBe(true);
	});

	it('a reduced run: waits (any skipped tier or subset sweep), while a full run passes', async () => {
		expect(isFullCiRun(fullJobs()).full).toBe(true);
		const reducedCases: [string, WorkflowJob[]][] = [
			[
				'subset sweeps',
				fullJobs({
					'ci sweep 2/3': { steps: { 'Sweeps (every one)': { conclusion: 'skipped' } } }
				})
			],
			[
				'assets skipped',
				fullJobs({
					'ci assets': {
						steps: { 'Asset pipeline (tests, bake, drift check)': { conclusion: 'skipped' } }
					}
				})
			],
			[
				'docs-only ci fast',
				fullJobs({
					'ci fast 2/2': {
						steps: { 'Run npm run ci:fast -- --shard 2/2': { conclusion: 'skipped' } }
					}
				})
			],
			[
				'visual skipped in ci build',
				fullJobs({
					'ci build': { steps: { 'First-play budget': { conclusion: 'skipped' } } }
				})
			],
			[
				'visual shard skipped',
				fullJobs({
					'visual 3/3': {
						steps: { 'Run npm run visual -- --shard 3/3': { conclusion: 'skipped' } }
					}
				})
			],
			[
				'shadows skipped',
				fullJobs({
					'visual shadows': { steps: { 'Run npm run shadows': { conclusion: 'skipped' } } }
				})
			],
			['missing visual job', fullJobs().filter((j) => j.name !== 'visual')]
		];
		for (const [label, jobs] of reducedCases) {
			expect(isFullCiRun(jobs).full, label).toBe(false);
			const f = setup({ mainRuns: [], mainTree: { workflowJobs: async () => jobs } });
			expect(await runSweep(f.deps), label).toEqual([]);
			expect(
				f.lines.some((l) => l.includes('ignoring same-tree ci.yml run 52383774843')),
				label
			).toBe(true);
		}
		// If the newest matching run was reduced, an older full matching run still counts.
		const fallback = setup({
			mainRuns: [],
			mainTree: {
				recentCiRuns: async () => [ciRun({ id: 9002 }), ciRun({ id: 9001 })],
				workflowJobs: async (id) =>
					id === 9002
						? fullJobs({
								'ci assets': {
									steps: { 'Asset pipeline (tests, bake, drift check)': { conclusion: 'skipped' } }
								}
							})
						: fullJobs()
			}
		});
		expect(await runSweep(fallback.deps)).toEqual([3615]);
		expect(fallback.lines.some((l) => l.includes('run 9001'))).toBe(true);
	});

	it('a fork run (or another workflow / no branch): waits', async () => {
		const badRuns = [
			ciRun({ headRepo: 'stranger/Robotech' }),
			ciRun({ headRepo: null }),
			ciRun({ repo: 'stranger/Robotech' }),
			ciRun({ headBranch: null }),
			ciRun({ headBranch: '' }),
			ciRun({ path: '.github/workflows/other.yml' })
		];
		for (const bad of badRuns) {
			const f = setup({ mainRuns: [], mainTree: { recentCiRuns: async () => [bad] } });
			expect(await runSweep(f.deps)).toEqual([]);
			expect(f.counts().jobsLookups).toBe(0);
		}
		// Same run on this repo's own branch merges.
		const own = setup({ mainRuns: [], mainTree: { recentCiRuns: async () => [ciRun()] } });
		expect(await runSweep(own.deps)).toEqual([3615]);
	});

	it("main's own ci red (or already completed / failing part): holds, never overridden by a same-tree run", async () => {
		const redMain = setup({
			mainRuns: [run('ci', 'failure')],
			bugs: [{ number: 1670, body: '<!-- red-ci-test: x -->' }]
		});
		expect(await runSweep(redMain.deps)).toEqual([]);
		expect(redMain.lines).toContain('#3615: skip, main red (#1670)');
		expect(redMain.counts()).toEqual({ treeLookups: 0, runsLookups: 0, jobsLookups: 0 });

		// Even a completed cancelled main ci or an already-failed ci part wins over tree reuse.
		const cancelledMain = setup({ mainRuns: [run('ci', 'cancelled')] });
		expect(await runSweep(cancelledMain.deps)).toEqual([]);
		expect(cancelledMain.counts()).toEqual({ treeLookups: 0, runsLookups: 0, jobsLookups: 0 });

		const failedPart = setup({ mainRuns: [run('ci fast', 'failure')] });
		expect(await runSweep(failedPart.deps)).toEqual([]);
		expect(failedPart.counts()).toEqual({ treeLookups: 0, runsLookups: 0, jobsLookups: 0 });

		// Meanwhile an in-progress main ci with no failure yet uses the same-tree run.
		const runningMain = setup({ mainRuns: [run('ci', null, 'in_progress')] });
		expect(await runSweep(runningMain.deps)).toEqual([3615]);
	});

	it('a read error (tree, runs, or jobs): waits as today without throwing', async () => {
		const errTree = setup({
			mainRuns: [],
			mainTree: {
				treeOf: async () => {
					throw new Error('502');
				}
			}
		});
		expect(await runSweep(errTree.deps)).toEqual([]);
		expect(errTree.lines.some((l) => l.includes('could not check same-tree ci runs (502)'))).toBe(
			true
		);

		const errRuns = setup({
			mainRuns: [],
			mainTree: {
				recentCiRuns: async () => {
					throw new Error('503');
				}
			}
		});
		expect(await runSweep(errRuns.deps)).toEqual([]);
		expect(errRuns.lines.some((l) => l.includes('could not check same-tree ci runs (503)'))).toBe(
			true
		);

		const errJobs = setup({
			mainRuns: [],
			mainTree: {
				workflowJobs: async () => {
					throw new Error('504');
				}
			}
		});
		expect(await runSweep(errJobs.deps)).toEqual([]);
		expect(
			errJobs.lines.some((l) => l.includes('could not read jobs for ci.yml run 52383774843 (504)'))
		).toBe(true);
	});

	it("the run's head did not contain main when it was tested: waits; one that did merges", async () => {
		// GitHub tested the merge of the head with main, so a stale head's own tree was never tested.
		const stale = setup({ mainRuns: [], mainTree: { contains: async () => false } });
		expect(await runSweep(stale.deps)).toEqual([]);
		expect(stale.compared).toEqual([`${MAIN_BEFORE}...${BATCH_SHA}`]);
		expect(
			stale.lines.some(
				(l) =>
					l.includes('ignoring same-tree ci.yml run 52383774843') &&
					l.includes('did not contain main 796e714')
			)
		).toBe(true);

		const current = setup({
			mainRuns: [],
			mainTree: { contains: async (_sha, mainSha) => mainSha === MAIN_BEFORE }
		});
		expect(await runSweep(current.deps)).toEqual([3615]);
		expect(current.compared).toEqual([`${MAIN_BEFORE}...${BATCH_SHA}`]);
	});

	it('a stale newer run does not hide an older one whose head contained main', async () => {
		const f = setup({
			mainRuns: [],
			mainTree: {
				recentCiRuns: async () => [ciRun({ id: 9002, headSha: 'stale' }), ciRun({ id: 9001 })],
				contains: async (sha) => sha !== 'stale'
			}
		});
		expect(await runSweep(f.deps)).toEqual([3615]);
		expect(f.lines.some((l) => l.includes('#3615: merged') && l.includes('run 9001'))).toBe(true);
	});

	it('main moved within a minute of the run: the head must contain the newer main', async () => {
		const f = setup({
			mainRuns: [],
			mainTree: {
				mainMoves: async () => [{ at: '2026-12-28T20:55:50Z', sha: 'newer' }, ...MOVES.slice(1)],
				contains: async (_sha, mainSha) => mainSha !== 'newer'
			}
		});
		expect(await runSweep(f.deps)).toEqual([]);
		expect(f.compared).toEqual([`newer...${BATCH_SHA}`]);
	});

	it('main at the time of the run cannot be read: waits', async () => {
		const fail = async () => {
			throw new Error('502');
		};
		const unread: Partial<MainTreeDeps>[] = [
			{ mainMoves: fail },
			{ contains: fail },
			{ mainMoves: async () => [] },
			// The moves listed do not reach back to the run.
			{ mainMoves: async () => MOVES.slice(0, 1) },
			{ mainMoves: async () => [{ at: 'not a time', sha: MAIN_BEFORE }] },
			{ recentCiRuns: async () => [ciRun({ createdAt: '' })] }
		];
		for (const [i, mainTree] of unread.entries()) {
			const f = setup({ mainRuns: [], mainTree });
			expect(await runSweep(f.deps), `case ${i}`).toEqual([]);
			expect(
				f.lines.some((l) => l.includes('could not read main as of ci.yml run 52383774843')),
				`case ${i}`
			).toBe(true);
		}
	});

	it('githubDeps wires mainTree through the counted client and costs 5 calls on a match', async () => {
		const seen: string[] = [];
		const calls = countCalls(async (url) => {
			seen.push(url);
			const path = new URL(url).pathname;
			if (path === `/repos/${REPO}/commits/${MAIN_SHA}`) {
				return new Response(JSON.stringify({ commit: { tree: { sha: TREE_A } } }));
			}
			if (path === `/repos/${REPO}/actions/workflows/ci.yml/runs`) {
				return new Response(
					JSON.stringify({
						workflow_runs: [
							{
								id: 52383774843,
								path: CI_WORKFLOW_PATH,
								repository: { full_name: REPO },
								head_repository: { full_name: REPO },
								head_branch: 'batch/796e714-3616-3622',
								head_sha: BATCH_SHA,
								head_commit: { id: BATCH_SHA, tree_id: TREE_A },
								status: 'completed',
								conclusion: 'success',
								created_at: '2026-12-28T20:55:36Z'
							}
						]
					})
				);
			}
			if (path === `/repos/${REPO}/actions/runs/52383774843/jobs`) {
				return new Response(JSON.stringify({ jobs: fullJobs() }));
			}
			if (path === `/repos/${REPO}/activity`) {
				expect(new URL(url).searchParams.get('ref')).toBe('refs/heads/main');
				return new Response(
					JSON.stringify(MOVES.map((m) => ({ timestamp: m.at, after: m.sha, before: 'x' })))
				);
			}
			if (path === `/repos/${REPO}/compare/${MAIN_BEFORE}...${BATCH_SHA}`) {
				return new Response(JSON.stringify({ behind_by: 0 }));
			}
			return new Response('not found', { status: 404 });
		});
		const deps = githubDeps(REPO, 'tok', undefined, patientFetch(calls.send));
		expect(deps.mainTree).toBeDefined();
		const hit = await findGreenTreeRun(deps.mainTree!, MAIN_SHA, REPO, () => {});
		expect(hit).toEqual({
			runId: 52383774843,
			headSha: BATCH_SHA,
			headBranch: 'batch/796e714-3616-3622',
			treeSha: TREE_A
		});
		expect(seen).toHaveLength(5);
		expect(calls.line()).toContain('GitHub calls: 5 (0 repeat reads)');
	});

	describe('FULL_CI_STEPS matches .github/workflows/ci.yml', () => {
		const yml = readFileSync(join(process.cwd(), '.github/workflows/ci.yml'), 'utf8');
		/** Drift after replacing the one `from` in ci.yml. */
		const after = (from: string, to: string) => {
			expect(yml.split(from), `ci.yml should hold "${from}" once`).toHaveLength(2);
			return ciDrift(
				yml.replace(from, () => to),
				FULL_CI_STEPS
			).join('\n');
		};

		it('today: every job and conditional step is listed or a known exception', () => {
			expect(ciDrift(yml, FULL_CI_STEPS)).toEqual([]);
		});

		it('fails on a new conditional step, named or not', () => {
			const at = '      - name: First-play budget\n';
			expect(
				after(
					at,
					`      - name: Relay\n        if: steps.scope.outputs.relay == 'true'\n        run: npm run relay\n${at}`
				)
			).toContain('ci build: conditional step "Relay"');
			expect(
				after(
					at,
					`      - if: steps.scope.outputs.relay == 'true'\n        run: npm run relay\n${at}`
				)
			).toContain('ci build: conditional step "Run npm run relay"');
		});

		it('fails on a new job and on a new matrix shard', () => {
			const at = '  # The build and credits:verify; skipped for a docs-only PR.\n';
			expect(
				after(
					at,
					`  ci-relay:\n    name: ci relay\n    runs-on: ubuntu-latest\n    steps:\n      - run: npm run relay\n${at}`
				)
			).toContain('job "ci relay"');
			const shards = yml.replaceAll('shard: [1, 2, 3]', 'shard: [1, 2, 3, 4]');
			expect(ciDrift(shards, FULL_CI_STEPS).join('\n')).toContain('job "ci sweep 4/3"');
		});

		it('fails on a renamed job or step, even when a comment still holds the old text', () => {
			const job = after('    name: visual shadows\n', '    name: visual shade\n');
			expect(job).toContain('job "visual shade"');
			expect(job).toContain('job "visual shadows"');
			const fast = after('        run: npm run ci:fast -- ', '        run: npm run ci:quick -- ');
			expect(fast).toContain('"Run npm run ci:fast -- --shard 1/2"');
			expect(fast).toContain('"Run npm run ci:fast -- --shard 2/2"');
			expect(after('- name: Accessibility\n', '- name: A11y\n')).toContain('"Accessibility"');
		});

		it('fails on a layout it cannot read', () => {
			expect(ciDrift('name: CI\n', FULL_CI_STEPS)).not.toEqual([]);
			expect(after('    name: ci assets\n', '    name: ${{ matrix.tier }}\n')).not.toBe('');
		});
	});
});
