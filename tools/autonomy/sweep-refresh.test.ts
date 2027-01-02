import { describe, expect, it } from 'vitest';
import { flaggedKeys, type CheckRun, type OpenPr } from './merge-sweep';
import { Stop } from './refresh-merge';
import {
	MAX_PER_RUN,
	decideRefresh,
	failedRefreshComment,
	followUpLive,
	mainCiKilled,
	outcomeOf,
	refreshMarks,
	runRefreshPass,
	stuckRefreshComment,
	type PrComment,
	type RefreshDeps
} from './sweep-refresh';

const REPO = 'baldie/Robotech';
const MAIN = 'm'.repeat(40);
const NOW = new Date('2026-12-14T18:00:00Z');
const pr = (number: number, over: Partial<OpenPr> = {}): OpenPr => ({
	number,
	draft: false,
	headSha: `sha${number}`,
	headRepo: REPO,
	headRef: `issue-${number}`,
	labels: [],
	...over
});
const input = (over: Partial<Parameters<typeof decideRefresh>[0]> = {}) => ({
	pr: pr(1),
	repo: REPO,
	draft: false,
	mergeableState: 'behind',
	headSha: 'sha1',
	mainSha: MAIN,
	behindBy: 3,
	marks: [],
	followUp: false,
	...over
});

describe('decideRefresh (#1415)', () => {
	it('refreshes a PR that is behind main', () => {
		expect(decideRefresh(input())).toMatchObject({ kind: 'refresh', reason: 'behind main by 3' });
	});

	it('refreshes a conflicting PR: the merge itself tells PNG and append-only clashes from code', () => {
		expect(decideRefresh(input({ mergeableState: 'dirty' })).kind).toBe('refresh');
	});

	it('skips a PR already refreshed (or tried) at this head and this main head', () => {
		const marks = [{ head: 'sha1', main: MAIN, outcome: 'stopped' }];
		expect(decideRefresh(input({ marks }))).toMatchObject({
			kind: 'skip',
			reason: 'already tried at this head and this main'
		});
	});

	it('tries again once main or the branch moves', () => {
		expect(
			decideRefresh(input({ marks: [{ head: 'sha1', main: 'old', outcome: 'stopped' }] })).kind
		).toBe('refresh');
		expect(
			decideRefresh(input({ marks: [{ head: 'old', main: MAIN, outcome: 'failed' }] })).kind
		).toBe('refresh');
	});

	it("skips a PR that already holds main's head (a refresh it already pushed)", () => {
		expect(decideRefresh(input({ mergeableState: 'dirty', behindBy: 0 })).kind).toBe('skip');
	});

	it('skips clean, blocked, unknown and unstable PRs', () => {
		for (const s of ['clean', 'blocked', 'unknown', 'unstable', 'draft']) {
			expect(decideRefresh(input({ mergeableState: s })).kind).toBe('skip');
		}
	});

	it('refreshes an unstable PR only when every red check was cancelled (#1443)', () => {
		expect(decideRefresh(input({ mergeableState: 'unstable', cancelledOnly: true })).kind).toBe(
			'refresh'
		);
		expect(decideRefresh(input({ mergeableState: 'unstable', cancelledOnly: false })).kind).toBe(
			'skip'
		);
		expect(
			decideRefresh(input({ mergeableState: 'unstable', cancelledOnly: true, behindBy: 0 })).kind
		).toBe('skip');
	});

	it('keeps off a PR a follow-up builder holds, a draft, a fork, a non-agent branch, a moved head', () => {
		expect(decideRefresh(input({ followUp: true })).kind).toBe('skip');
		expect(decideRefresh(input({ draft: true })).kind).toBe('skip');
		expect(decideRefresh(input({ pr: pr(1, { headRepo: 'someone/fork' }) })).kind).toBe('skip');
		expect(decideRefresh(input({ pr: pr(1, { headRef: 'claude/x' }) })).kind).toBe('skip');
		expect(decideRefresh(input({ headSha: 'newer' })).kind).toBe('skip');
	});

	it('refreshes a ready clean PR behind a killed main, skipping unready or current ones (#4535)', () => {
		const clean = (over: Partial<Parameters<typeof decideRefresh>[0]> = {}) =>
			input({ mergeableState: 'clean', mainCiKilled: true, checksGreen: true, ...over });
		expect(decideRefresh(clean())).toMatchObject({
			kind: 'refresh',
			reason: "main's ci run was killed (parts cancelled, none failed); behind main by 3"
		});
		expect(decideRefresh(clean({ mainCiKilled: false })).kind).toBe('skip');
		expect(decideRefresh(clean({ checksGreen: false })).kind).toBe('skip');
		expect(decideRefresh(input({ mergeableState: 'clean', mainCiKilled: true })).kind).toBe('skip');
		expect(decideRefresh(clean({ behindBy: 0 })).kind).toBe('skip');
		expect(decideRefresh(clean({ labels: ['held'] })).kind).toBe('skip');
		expect(decideRefresh(clean({ labels: ['stuck'] })).kind).toBe('skip');
		expect(decideRefresh(clean({ culprit: true })).kind).toBe('skip');
		expect(decideRefresh(clean({ followUp: true })).kind).toBe('skip');
		expect(decideRefresh(clean({ running: 'ci fast 1/2 in_progress' })).kind).toBe('skip');
		expect(
			decideRefresh(clean({ marks: [{ head: 'sha1', main: MAIN, outcome: 'failed' }] })).kind
		).toBe('skip');
	});
});

describe('mainCiKilled (#4535)', () => {
	const done = (id: number, name: string, conclusion: string | null): CheckRun => ({
		id,
		name,
		status: 'completed',
		conclusion
	});
	const going = (id: number, name: string, status = 'in_progress'): CheckRun => ({
		id,
		name,
		status,
		conclusion: null
	});

	it('matches when main ci ended with parts cancelled and none failed (the 896b532d incident)', () => {
		expect(
			mainCiKilled([
				done(1, 'ci assets', 'success'),
				done(2, 'ci fast 1/2', 'cancelled'),
				done(3, 'ci fast 2/2', 'cancelled'),
				done(4, 'ci build', 'cancelled'),
				done(5, 'visual shadows', 'success'),
				done(6, 'visual 1/3', 'cancelled'),
				done(7, 'sweep', 'success')
			])
		).toBe(true);
		expect(mainCiKilled([done(1, 'ci fast 1/2', 'cancelled'), done(2, 'ci', 'cancelled')])).toBe(
			true
		);
		expect(mainCiKilled([done(1, 'ci fast 1/2', 'cancelled'), done(2, 'ci', 'skipped')])).toBe(
			true
		);
		expect(
			mainCiKilled([
				{
					id: 1,
					name: 'ci fast 1/2',
					status: 'in_progress',
					conclusion: 'cancelled',
					completedAt: '2026-12-14T17:55:00Z'
				}
			])
		).toBe(true);
	});

	it('is false when nothing ran, or only non-CI checks were cancelled', () => {
		expect(mainCiKilled([])).toBe(false);
		expect(mainCiKilled([done(1, 'sweep', 'cancelled'), done(2, 'deploy', 'success')])).toBe(false);
		expect(mainCiKilled([done(1, 'visual 1/3', 'cancelled')])).toBe(false);
	});

	it('is false while main ci is queued, running, waiting on its aggregator, or re-running', () => {
		expect(mainCiKilled([going(1, 'ci fast 1/2', 'queued')])).toBe(false);
		expect(mainCiKilled([done(1, 'ci assets', 'success'), going(2, 'ci fast 1/2')])).toBe(false);
		expect(mainCiKilled([done(1, 'ci fast 1/2', 'cancelled'), going(2, 'ci fast 2/2')])).toBe(
			false
		);
		expect(mainCiKilled([done(1, 'ci fast 1/2', 'cancelled'), going(2, 'visual 1/3')])).toBe(false);
		expect(mainCiKilled([done(1, 'ci fast 1/2', 'success'), done(2, 'ci assets', 'success')])).toBe(
			false
		);
		expect(
			mainCiKilled([done(1, 'ci fast 1/2', 'cancelled'), going(2, 'ci fast 1/2', 'queued')])
		).toBe(false);
	});

	it('is false when main ci is green or red, or any part really failed', () => {
		expect(mainCiKilled([done(1, 'ci fast 1/2', 'success'), done(2, 'ci', 'success')])).toBe(false);
		expect(
			mainCiKilled([
				done(1, 'ci fast 1/2', 'cancelled'),
				done(2, 'ci fast 1/2', 'success'),
				done(3, 'ci', 'success')
			])
		).toBe(false);
		expect(mainCiKilled([done(1, 'ci', 'success'), done(2, 'visual 1/3', 'cancelled')])).toBe(
			false
		);
		expect(mainCiKilled([done(1, 'ci fast 1/2', 'failure'), done(2, 'ci', 'failure')])).toBe(false);
		expect(mainCiKilled([done(1, 'ci fast 1/2', 'cancelled'), done(2, 'ci', 'failure')])).toBe(
			false
		);
		expect(
			mainCiKilled([done(1, 'ci fast 1/2', 'failure'), done(2, 'ci fast 2/2', 'cancelled')])
		).toBe(false);
		expect(
			mainCiKilled([done(1, 'ci fast 1/2', 'timed_out'), done(2, 'ci fast 2/2', 'cancelled')])
		).toBe(false);
		expect(
			mainCiKilled([done(1, 'ci fast 1/2', 'cancelled'), done(2, 'visual 1/3', 'failure')])
		).toBe(false);
		// Older red ci stays red when a partial re-run is cancelled without a newer ci check.
		expect(
			mainCiKilled([
				done(1, 'ci fast 1/2', 'failure'),
				done(2, 'ci', 'failure'),
				done(3, 'ci fast 1/2', 'cancelled')
			])
		).toBe(false);
	});
});

describe('outcomeOf (#1415)', () => {
	it('a Stop (code conflict, red ci:fast) means stuck, with the cause', () => {
		expect(outcomeOf({ error: new Stop('code conflicts with main: src/a.ts') })).toEqual({
			kind: 'stuck',
			cause: 'code conflicts with main: src/a.ts'
		});
	});

	it('any other error is a failure, not stuck', () => {
		expect(outcomeOf({ error: new Error('npm ci failed') })).toEqual({
			kind: 'failed',
			reason: 'npm ci failed'
		});
	});

	it('a merge is pushed; no merge is current', () => {
		expect(outcomeOf({ merged: true, resolved: ['Taste.md'] })).toEqual({
			kind: 'pushed',
			resolved: ['Taste.md']
		});
		expect(outcomeOf({ merged: false })).toEqual({ kind: 'current' });
	});
});

describe('markers (#1415)', () => {
	it('the stuck comment records the attempt, and no stuck tag (#1414: the key goes to the status)', () => {
		const body = stuckRefreshComment('abc1234', MAIN, 'code conflicts with main: src/a.ts');
		expect(refreshMarks([{ body }])).toEqual([{ head: 'abc1234', main: MAIN, outcome: 'stopped' }]);
		expect(flaggedKeys([{ body }])).toEqual([]);
		expect(body).toContain('code conflicts with main: src/a.ts');
	});

	it('the failure note records the attempt and no stuck key', () => {
		const body = failedRefreshComment('sha1', MAIN, 'npm ci failed');
		expect(refreshMarks([{ body }])).toEqual([{ head: 'sha1', main: MAIN, outcome: 'failed' }]);
		expect(flaggedKeys([{ body }])).toEqual([]);
	});

	it('reads a live follow-up lease from trusted comments only, until it ends or runs out', () => {
		const lease = (until: string, trusted = true): PrComment => ({
			body: `<!-- follow-up: tower-cloud run=x until=${until} -->`,
			trusted
		});
		expect(followUpLive([lease('2026-12-14T19:00:00Z')], NOW)).toBe(true);
		expect(followUpLive([lease('2026-12-14T17:00:00Z')], NOW)).toBe(false);
		expect(followUpLive([lease('2026-12-14T19:00:00Z', false)], NOW)).toBe(false);
		const done = { body: '<!-- follow-up-done: tower-cloud run=x -->', trusted: true };
		expect(followUpLive([lease('2026-12-14T19:00:00Z'), done], NOW)).toBe(false);
	});
});

interface Fake {
	deps: RefreshDeps;
	refreshed: string[];
	labelled: number[];
	comments: { n: number; body: string }[];
	recorded: { n: number; key: string }[];
	logs: string[];
	checkRunCalls: string[];
}

function fake(
	prs: {
		pr: OpenPr;
		state: string;
		behind?: number;
		comments?: PrComment[];
		runs?: CheckRun[];
	}[],
	refresh: (ref: string) => { merged: boolean; resolved?: string[] },
	mainRuns: CheckRun[] = []
): Fake {
	const f: Fake = {
		refreshed: [],
		labelled: [],
		comments: [],
		recorded: [],
		logs: [],
		checkRunCalls: [],
		deps: undefined as never
	};
	const by = new Map(prs.map((p) => [p.pr.number, p]));
	f.deps = {
		repo: REPO,
		now: () => NOW,
		log: (line) => void f.logs.push(line),
		listOpenPrs: async () => prs.map((p) => p.pr),
		getPr: async (n) => {
			const p = by.get(n)!;
			return {
				headSha: p.pr.headSha,
				mergeableState: p.state,
				draft: p.pr.draft,
				...(p.pr.labels ? { labels: p.pr.labels } : {})
			};
		},
		mainSha: async () => MAIN,
		behindBy: async (sha) => [...by.values()].find((p) => p.pr.headSha === sha)?.behind ?? 2,
		prComments: async (n) => by.get(n)?.comments ?? [],
		checkRuns: async (sha) => {
			f.checkRunCalls.push(sha);
			if (sha === MAIN) return mainRuns;
			return [...by.values()].find((p) => p.pr.headSha === sha)?.runs ?? [];
		},
		ensureLabel: async () => undefined,
		addLabel: async (n) => void f.labelled.push(n),
		comment: async (n, body) => void f.comments.push({ n, body }),
		recordStuck: async (n, key) => void f.recorded.push({ n, key }),
		refresh: async (ref) => {
			f.refreshed.push(ref);
			return refresh(ref);
		}
	};
	return f;
}

describe('runRefreshPass (#1415)', () => {
	it('refreshes behind and conflicting PRs, oldest first, at most MAX_PER_RUN', async () => {
		const f = fake(
			[
				{ pr: pr(5), state: 'dirty' },
				{ pr: pr(3), state: 'behind' },
				{ pr: pr(4), state: 'clean' },
				{ pr: pr(7), state: 'behind' }
			],
			() => ({ merged: true })
		);
		const out = await runRefreshPass(f.deps);
		expect(MAX_PER_RUN).toBe(2);
		expect(f.refreshed).toEqual(['issue-3', 'issue-5']);
		expect(out.map((o) => o.outcome.kind)).toEqual(['pushed', 'pushed']);
		expect(f.labelled).toEqual([]);
		expect(f.comments).toEqual([]);
	});

	it('labels a code conflict stuck at once, with the cause, and moves on to the next', async () => {
		const f = fake(
			[
				{ pr: pr(3), state: 'dirty' },
				{ pr: pr(4), state: 'behind' }
			],
			(ref) => {
				if (ref === 'issue-3') throw new Stop('code conflicts with main: src/core/loop.ts');
				return { merged: true };
			}
		);
		const out = await runRefreshPass(f.deps);
		expect(out.map((o) => o.outcome.kind)).toEqual(['stuck', 'pushed']);
		expect(f.labelled).toEqual([3]);
		expect(f.recorded).toEqual([{ n: 3, key: 'sha3 refresh' }]);
		expect(f.comments).toHaveLength(1);
		expect(f.comments[0]!.n).toBe(3);
		expect(f.comments[0]!.body).toContain('code conflicts with main: src/core/loop.ts');
		expect(f.comments[0]!.body).toContain(`<!-- sweep-refresh: sha3 ${MAIN} stopped -->`);
	});

	it('notes a failure without labelling', async () => {
		const f = fake([{ pr: pr(3), state: 'behind' }], () => {
			throw new Error('npm ci failed (exit 1)');
		});
		const out = await runRefreshPass(f.deps);
		expect(out[0]!.outcome.kind).toBe('failed');
		expect(f.labelled).toEqual([]);
		expect(f.comments[0]!.body).toContain('npm ci failed');
	});

	it('skips a PR already tried at this main head, so a busy main does not loop', async () => {
		const tried = { body: stuckRefreshComment('sha3', MAIN, 'x'), trusted: true };
		const f = fake(
			[
				{ pr: pr(3), state: 'dirty', comments: [tried] },
				{ pr: pr(4), state: 'behind', behind: 0 }
			],
			() => ({ merged: true })
		);
		expect(await runRefreshPass(f.deps)).toEqual([]);
		expect(f.refreshed).toEqual([]);
	});

	it('refreshes an unstable PR whose only red check was cancelled, not one with a real failure (#1443)', async () => {
		const check = (id: number, name: string, conclusion: string): CheckRun => ({
			id,
			name,
			status: 'completed',
			conclusion
		});
		const f = fake(
			[
				{
					pr: pr(3),
					state: 'unstable',
					runs: [check(1, 'ci', 'failure'), check(2, 'visual', 'success')]
				},
				{
					pr: pr(4),
					state: 'unstable',
					runs: [check(3, 'ci', 'cancelled'), check(4, 'visual', 'success')]
				},
				{
					pr: pr(5),
					state: 'unstable',
					runs: [check(5, 'ci', 'cancelled'), check(6, 'visual', 'failure')]
				}
			],
			() => ({ merged: true })
		);
		const out = await runRefreshPass(f.deps);
		expect(f.refreshed).toEqual(['issue-4']);
		expect(out.map((o) => o.outcome.kind)).toEqual(['pushed']);
	});

	// #3805: a refresh push cancels the PR's running CI and starts it over. `ci`
	// and `visual` are created only once all their parts are done, so while CI
	// runs a head shows parts such as `ci fast` and neither required check.
	const at = (minutesAgo: number) => new Date(NOW.getTime() - minutesAgo * 60_000).toISOString();
	const done = (id: number, name: string, conclusion = 'success', ago = 20): CheckRun => ({
		id,
		name,
		status: 'completed',
		conclusion,
		startedAt: at(ago)
	});
	const going = (id: number, name: string, status = 'in_progress', ago = 10): CheckRun => ({
		id,
		name,
		status,
		conclusion: null,
		startedAt: at(ago)
	});
	const refreshedWith = async (runs: CheckRun[], state = 'behind') => {
		const f = fake([{ pr: pr(3), state, runs }], () => ({ merged: true }));
		await runRefreshPass(f.deps);
		return f.refreshed;
	};

	it.each<[string, CheckRun[]]>([
		['visual itself is running', [done(1, 'ci'), going(2, 'visual')]],
		['a part of ci is running and ci is not there yet', [going(1, 'ci fast'), done(2, 'visual')]],
		['a part of visual is queued', [done(1, 'ci'), going(2, 'visual 1/3', 'queued')]],
		['every part is done but ci has not reported', [done(1, 'ci fast'), done(2, 'visual')]],
		[
			'a failed part is being run again under an old red ci',
			[done(1, 'ci', 'failure'), done(2, 'visual'), going(3, 'ci fast')]
		],
		[
			'ci is running again after an older run that passed',
			[done(1, 'ci'), done(2, 'visual'), going(3, 'ci')]
		]
	])('leaves a PR alone while its required checks run: %s (#3805)', async (_, runs) => {
		expect(await refreshedWith(runs)).toEqual([]);
		expect(await refreshedWith(runs, 'dirty')).toEqual([]);
	});

	it('refreshes it once they finish, green or red (#3805)', async () => {
		const parts = [done(1, 'ci fast'), done(2, 'visual 1/3')];
		expect(await refreshedWith([...parts, done(3, 'ci'), done(4, 'visual')])).toEqual(['issue-3']);
		expect(await refreshedWith([...parts, done(3, 'ci', 'failure'), done(4, 'visual')])).toEqual([
			'issue-3'
		]);
	});

	it('does not wait for checks that never started, or that nobody requires (#3805)', async () => {
		// GitHub starts no pull_request CI on a head that conflicts with main.
		expect(await refreshedWith([], 'dirty')).toEqual(['issue-3']);
		expect(
			await refreshedWith([done(1, 'ci'), done(2, 'visual'), going(3, 'Vercel Preview Comments')])
		).toEqual(['issue-3']);
	});

	it('does not wait for ever on a check GitHub left hanging (#1973, #3805)', async () => {
		expect(await refreshedWith([done(1, 'ci'), going(2, 'visual', 'in_progress', 121)])).toEqual([
			'issue-3'
		]);
		// Marked in_progress, but it carries a conclusion and an end: finished.
		const ended = { ...going(2, 'visual'), conclusion: 'success', completedAt: at(1) };
		expect(await refreshedWith([done(1, 'ci'), ended])).toEqual(['issue-3']);
	});

	it('a PR skipped for running checks takes no place in the cap (#3805)', async () => {
		const running = [going(1, 'ci fast')];
		const f = fake(
			[
				{ pr: pr(3), state: 'behind', runs: running },
				{ pr: pr(4), state: 'behind' },
				{ pr: pr(5), state: 'dirty', runs: running },
				{ pr: pr(6), state: 'dirty' },
				{ pr: pr(7), state: 'behind' }
			],
			() => ({ merged: true })
		);
		await runRefreshPass(f.deps);
		expect(f.refreshed).toEqual(['issue-4', 'issue-6']);
	});

	it('does nothing with a cap of 0', async () => {
		const f = fake([{ pr: pr(3), state: 'behind' }], () => ({ merged: true }));
		expect(await runRefreshPass(f.deps, 0)).toEqual([]);
		expect(f.refreshed).toEqual([]);
	});

	describe('when main ci was killed (#4535)', () => {
		const greenPr: CheckRun[] = [done(1, 'ci'), done(2, 'visual')];
		const killedMain: CheckRun[] = [
			done(10, 'ci assets', 'success'),
			done(11, 'ci fast 1/2', 'cancelled'),
			done(12, 'ci build', 'cancelled'),
			done(13, 'visual 1/3', 'cancelled')
		];

		it('refreshes one ready clean PR behind main and logs why', async () => {
			const f = fake(
				[
					{ pr: pr(3), state: 'clean', runs: greenPr },
					{ pr: pr(4), state: 'clean', runs: greenPr }
				],
				() => ({ merged: true }),
				killedMain
			);
			const out = await runRefreshPass(f.deps);
			expect(f.refreshed).toEqual(['issue-3']);
			expect(out.map((o) => o.outcome.kind)).toEqual(['pushed']);
			expect(f.logs).toContain(
				`#3: refreshing issue-3 onto main ${MAIN.slice(0, 7)} (main's ci run was killed (parts cancelled, none failed); behind main by 2)`
			);
			expect(f.checkRunCalls.filter((sha) => sha === MAIN)).toHaveLength(1);
		});

		it('tries a clean PR at most once per PR head per main head', async () => {
			const tried = { body: failedRefreshComment('sha3', MAIN, 'network'), trusted: true };
			const f = fake(
				[{ pr: pr(3), state: 'clean', runs: greenPr, comments: [tried] }],
				() => ({ merged: true }),
				killedMain
			);
			expect(await runRefreshPass(f.deps)).toEqual([]);
			expect(f.refreshed).toEqual([]);
			expect(f.logs).toContain('#3: no refresh, already tried at this head and this main');
		});

		it('skips unready, held, current, or culprit clean PRs without spending the one slot', async () => {
			const culprit = { body: '<!-- batch-culprit: sha5 -->', trusted: true };
			const f = fake(
				[
					{ pr: pr(3, { labels: ['held'] }), state: 'clean', runs: greenPr },
					{ pr: pr(4), state: 'clean', runs: [done(1, 'ci')] },
					{ pr: pr(5), state: 'clean', runs: greenPr, comments: [culprit] },
					{ pr: pr(6), state: 'clean', runs: greenPr, behind: 0 },
					{ pr: pr(7), state: 'clean', runs: greenPr },
					{ pr: pr(8), state: 'clean', runs: greenPr }
				],
				() => ({ merged: true }),
				killedMain
			);
			await runRefreshPass(f.deps);
			expect(f.refreshed).toEqual(['issue-7']);
		});

		it.each<[string, CheckRun[]]>([
			['queued', [going(10, 'ci fast 1/2', 'queued')]],
			['running', [done(10, 'ci assets', 'success'), going(11, 'ci fast 1/2')]],
			['green', [done(10, 'ci fast 1/2', 'success'), done(11, 'ci', 'success')]],
			['red', [done(10, 'ci fast 1/2', 'failure'), done(11, 'ci', 'failure')]],
			[
				'a ci part really failed',
				[done(10, 'ci fast 1/2', 'failure'), done(11, 'ci fast 2/2', 'cancelled')]
			],
			[
				'a visual part really failed',
				[done(10, 'ci fast 1/2', 'cancelled'), done(11, 'visual 1/3', 'failure')]
			]
		])('does not refresh a clean PR while main ci is %s', async (_, mainRuns) => {
			const f = fake(
				[{ pr: pr(3), state: 'clean', runs: greenPr }],
				() => ({ merged: true }),
				mainRuns
			);
			expect(await runRefreshPass(f.deps)).toEqual([]);
			expect(f.refreshed).toEqual([]);
		});

		it('fails closed on clean PRs when main check runs cannot be read, without blocking behind PRs', async () => {
			const f = fake(
				[
					{ pr: pr(3), state: 'clean', runs: greenPr },
					{ pr: pr(4), state: 'behind' }
				],
				() => ({ merged: true })
			);
			const orig = f.deps.checkRuns;
			f.deps.checkRuns = async (sha) => {
				if (sha === MAIN) throw new Error('502 Bad Gateway');
				return orig(sha);
			};
			await runRefreshPass(f.deps);
			expect(f.refreshed).toEqual(['issue-4']);
			expect(f.logs.some((l) => l.includes('could not read check runs'))).toBe(true);
		});
	});
});
