import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	MAX_FILINGS,
	code,
	failedShotsIn,
	failedTestsIn,
	failingRun,
	greenMainShas,
	redBugFor,
	redDeps,
	firstParentChain,
	namesTest,
	runRedCi,
	testMarker,
	visualRunMarker,
	trustedRunIds,
	type ClosedBug,
	type MainCiRun,
	type RedDeps
} from './red-main.ts';
import type { CheckRun, MainCommit, OpenPr } from './merge-sweep.ts';

const REPO = 'baldie/Robotech';
const NOW = new Date('2026-12-15T12:00:00Z');
let id = 1;
const check = (
	name: string,
	conclusion: string | null,
	runId: number,
	status = 'completed'
): CheckRun => ({
	id: id++,
	name,
	status,
	conclusion,
	detailsUrl: `https://github.com/${REPO}/actions/runs/${runId}/job/${id}`
});
const commit = (sha: string): MainCommit => ({ sha, parents: ['p'], date: '2026-12-15T10:00:00Z' });
const TEST = 'src/core/haze.test.ts > haze > fades';

interface World {
	commits?: MainCommit[];
	mainCiRuns?: MainCiRun[] | (() => Promise<MainCiRun[]>);
	runs?: Record<string, CheckRun[]>;
	prs?: OpenPr[];
	tests?: Record<string, string[]>;
	shots?: Record<string, string[]>;
	reported?: number[];
	bugs?: { number: number; body: string }[];
	closed?: ClosedBug[];
}

function fake(w: World) {
	const filed: { title: string; body: string }[] = [];
	const comments: { n: number; body: string }[] = [];
	const logs: string[] = [];
	const bugs = [...(w.bugs ?? [])];
	const deps: RedDeps = {
		repo: REPO,
		now: () => NOW,
		log: (line) => {
			logs.push(line);
		},
		mainCommits: async () => ({ headSha: w.commits?.[0]?.sha ?? 'h', commits: w.commits ?? [] }),
		...(w.mainCiRuns !== undefined
			? {
					mainCiRuns:
						typeof w.mainCiRuns === 'function'
							? w.mainCiRuns
							: async () => w.mainCiRuns as MainCiRun[]
				}
			: {}),
		checkRuns: async (sha) => w.runs?.[sha] ?? [],
		listOpenPrs: async () => w.prs ?? [],
		failedTests: async (job) => w.tests?.[job.name] ?? [],
		failedShots: async (job) => w.shots?.[job.name] ?? [],
		reportedRuns: async () => new Set(w.reported ?? []),
		openRedBugs: async () => bugs,
		closedBugs: async () => w.closed ?? [],
		fileBug: async (title, body) => {
			filed.push({ title, body });
			bugs.push({ number: 900 + filed.length, body });
			return 900 + filed.length;
		},
		comment: async (n, body) => {
			comments.push({ n, body });
		}
	};
	return { deps, filed, comments, logs };
}

const redMain = (runId: number) => [
	check('ci', 'failure', runId),
	check('ci fast', 'failure', runId),
	check('visual', 'success', 77)
];

describe('runRedCi', () => {
	it('files one bug for a new failure on main, naming the merge, run and test', async () => {
		const w = fake({
			commits: [commit('abc1234567')],
			runs: { abc1234567: redMain(500) },
			tests: { 'ci fast': [TEST] }
		});
		await runRedCi(w.deps);
		expect(w.filed).toHaveLength(1);
		const { title, body } = w.filed[0]!;
		expect(title).toContain(TEST);
		expect(body).toContain('abc1234');
		expect(body).toContain('/actions/runs/500');
		expect(body).toContain(testMarker(TEST));
		expect(body).toContain('<!-- red-ci-run: 500 -->');
		expect(w.comments).toHaveLength(0);
	});

	it('reads the split ci fast jobs (#3680) like the one job', async () => {
		const w = fake({
			commits: [commit('abc7654321')],
			runs: {
				abc7654321: [
					check('ci', 'failure', 503),
					check('ci fast 1/2', 'success', 503),
					check('ci fast 2/2', 'failure', 503),
					check('visual', 'success', 77)
				]
			},
			tests: { 'ci fast 2/2': [TEST] }
		});
		await runRedCi(w.deps);
		expect(w.filed).toHaveLength(1);
		expect(w.filed[0]!.title).toContain(TEST);
		expect(w.filed[0]!.body).toContain('<!-- red-ci-run: 503 -->');
	});

	it('comments on the open bug when the same test fails again', async () => {
		const w = fake({
			commits: [commit('def1234567')],
			runs: { def1234567: redMain(501) },
			tests: { 'ci fast': [TEST] },
			bugs: [{ number: 42, body: `x\n${testMarker(TEST)}` }]
		});
		await runRedCi(w.deps);
		expect(w.filed).toHaveLength(0);
		expect(w.comments).toHaveLength(1);
		expect(w.comments[0]!.n).toBe(42);
		expect(w.comments[0]!.body).toContain('<!-- red-ci-run: 501 -->');
		expect(w.comments[0]!.body).toContain('def1234');
	});

	it('files nothing for a cancelled run (#1443)', async () => {
		const w = fake({
			commits: [commit('aaa1111111')],
			runs: { aaa1111111: [check('ci', 'cancelled', 502), check('ci fast', 'cancelled', 502)] },
			tests: { 'ci fast': [TEST] }
		});
		await runRedCi(w.deps);
		expect(w.filed).toHaveLength(0);
		expect(w.comments).toHaveLength(0);
	});

	it('comments a red PR run on the known test bug, and files nothing for an unknown test', async () => {
		const w = fake({
			prs: [
				{ number: 7, draft: false, headSha: 'pr7sha', headRepo: REPO },
				{ number: 8, draft: false, headSha: 'pr8sha', headRepo: REPO }
			],
			runs: {
				pr7sha: [check('ci', 'failure', 600), check('ci fast', 'failure', 600)],
				pr8sha: [check('ci', 'failure', 601), check('ci fast', 'failure', 601)]
			},
			tests: { 'ci fast': [TEST] },
			bugs: [{ number: 42, body: testMarker(TEST) }]
		});
		await runRedCi(w.deps);
		expect(w.comments.map((c) => c.n)).toEqual([42, 42]);
		expect(w.comments[0]!.body).toContain('#7');
		expect(w.filed).toHaveLength(0);

		const unknown = fake({
			prs: [{ number: 9, draft: false, headSha: 'pr9sha', headRepo: REPO }],
			runs: { pr9sha: [check('ci', 'failure', 602), check('ci fast', 'failure', 602)] },
			tests: { 'ci fast': ['other.test.ts > a > b'] },
			bugs: [{ number: 42, body: testMarker(TEST) }]
		});
		await runRedCi(unknown.deps);
		expect(unknown.filed).toHaveLength(0);
		expect(unknown.comments).toHaveLength(0);
	});

	it('skips a run it already reported', async () => {
		const w = fake({
			commits: [commit('bbb2222222')],
			runs: { bbb2222222: redMain(503) },
			tests: { 'ci fast': [TEST] },
			reported: [503]
		});
		await runRedCi(w.deps);
		expect(w.filed).toHaveLength(0);
		expect(w.comments).toHaveLength(0);
	});

	it('reports a run once even if the sweep runs twice', async () => {
		const w = fake({
			commits: [commit('ccc3333333')],
			runs: { ccc3333333: redMain(504) },
			tests: { 'ci fast': [TEST] }
		});
		await runRedCi(w.deps);
		const reported = new Set<number>([504]);
		w.deps.reportedRuns = async () => reported;
		await runRedCi(w.deps);
		expect(w.filed).toHaveLength(1);
	});

	it('falls back to the failing job name when no test name is readable', async () => {
		const w = fake({ commits: [commit('ddd4444444')], runs: { ddd4444444: redMain(505) } });
		await runRedCi(w.deps);
		expect(w.filed[0]!.body).toContain(testMarker('job: ci fast'));
	});
});

describe('review fixes', () => {
	it('files nothing when ci is failure only because a part was cancelled', async () => {
		const w = fake({
			commits: [commit('eee5555555')],
			runs: { eee5555555: [check('ci', 'failure', 510), check('ci build', 'cancelled', 510)] }
		});
		await runRedCi(w.deps);
		expect(w.filed).toHaveLength(0);
	});

	it('reports only first-parent merges of main, never PR-branch commits', async () => {
		const merge = { ...commit('mmm0000001'), parents: ['mmm0000000', 'branch0001'] };
		const branch = { ...commit('branch0001'), parents: ['mmm0000000'] };
		const base = { ...commit('mmm0000000'), parents: ['old'] };
		expect(firstParentChain('mmm0000001', [merge, branch, base]).map((c) => c.sha)).toEqual([
			'mmm0000000',
			'mmm0000001'
		]);
		const w = fake({
			commits: [merge, branch, base],
			runs: { branch0001: redMain(520) },
			tests: { 'ci fast': [TEST] }
		});
		await runRedCi(w.deps);
		expect(w.filed).toHaveLength(0);
	});

	it('ignores run markers a stranger wrote', () => {
		expect(
			trustedRunIds([
				{ login: 'stranger', body: '<!-- red-ci-run: 1 -->' },
				{ login: 'robotech-runner[bot]', body: '<!-- red-ci-run: 2 -->' },
				{ login: 'github-actions[bot]', body: '<!-- red-ci-run: 3 -->' },
				{ login: null, body: '<!-- red-ci-run: 4 -->' }
			])
		).toEqual([2, 3]);
	});

	it('never matches a PR run on a job-name key', async () => {
		const w = fake({
			prs: [{ number: 7, draft: false, headSha: 'pr7sha', headRepo: REPO }],
			runs: { pr7sha: [check('ci', 'failure', 530), check('ci fast', 'failure', 530)] },
			bugs: [{ number: 42, body: testMarker('job: ci fast') }]
		});
		await runRedCi(w.deps);
		expect(w.comments).toHaveLength(0);
	});

	it('does not count the visual shards as ci parts', async () => {
		const w = fake({
			commits: [commit('fff6666666')],
			runs: { fff6666666: [check('ci', 'failure', 540), check('visual 1/3', 'failure', 540)] }
		});
		await runRedCi(w.deps);
		expect(w.filed).toHaveLength(0);
	});

	it('files at most MAX_FILINGS bugs a sweep and leaves the rest for the next', async () => {
		const shas = ['s1', 's2', 's3', 's4'].map((x) => `${x}77777777`);
		const w = fake({
			commits: shas.map((sha, i) => ({ ...commit(sha), parents: [shas[i + 1] ?? 'p'] })),
			runs: Object.fromEntries(shas.map((sha, i) => [sha, redMain(550 + i)])),
			tests: { 'ci fast': [] }
		});
		w.deps.failedTests = async (job) => [`${job.id}.test.ts > t`];
		await runRedCi(w.deps);
		expect(w.filed).toHaveLength(MAX_FILINGS);
	});

	it('escapes backticks and @mentions in a test name', () => {
		expect(code('a `b` c')).toBe('`` a `b` c ``');
		expect(code('ping @someone')).not.toContain('@someone');
	});
});

describe('a test a closed bug already fixed (#1655)', () => {
	// #1535's shape: filed by hand, no markers, the test named in prose.
	const handFiled = (closedAt: string): ClosedBug => ({
		number: 1535,
		closedAt,
		body: '`src/core/haze.test.ts` > "haze" > **"fades"** fails some of the time.'
	});

	it('files nothing for an older red run of a test a bug closed after that merge', async () => {
		const w = fake({
			commits: [commit('old1234567')], // landed 10:00Z
			runs: { old1234567: redMain(700) },
			tests: { 'ci fast': [TEST] },
			closed: [handFiled('2026-12-15T10:21:00Z')]
		});
		await runRedCi(w.deps);
		expect(w.filed).toHaveLength(0);
		expect(w.comments).toHaveLength(0);
	});

	it('counts a closed red-ci bug by its marker too', async () => {
		const w = fake({
			commits: [commit('old7654321')],
			runs: { old7654321: redMain(701) },
			tests: { 'ci fast': [TEST] },
			closed: [{ number: 1649, closedAt: '2026-12-15T11:00:00Z', body: testMarker(TEST) }]
		});
		await runRedCi(w.deps);
		expect(w.filed).toHaveLength(0);
	});

	it('still files when the test went red again after the bug closed', async () => {
		const w = fake({
			commits: [commit('new1234567')], // landed 10:00Z
			runs: { new1234567: redMain(702) },
			tests: { 'ci fast': [TEST] },
			closed: [handFiled('2026-12-15T09:00:00Z')]
		});
		await runRedCi(w.deps);
		expect(w.filed).toHaveLength(1);
	});

	it('files only the tests the closed bug does not name', async () => {
		const w = fake({
			commits: [commit('mix1234567')],
			runs: { mix1234567: redMain(703) },
			tests: { 'ci fast': [TEST, 'src/core/other.test.ts > other > breaks'] },
			closed: [handFiled('2026-12-15T10:21:00Z')]
		});
		await runRedCi(w.deps);
		expect(w.filed).toHaveLength(1);
		expect(w.filed[0]!.body).not.toContain(testMarker(TEST));
		expect(w.filed[0]!.body).toContain('other > breaks');
	});

	it('never matches a job-name key by prose, only by marker', async () => {
		const w = fake({
			commits: [commit('job1234567')],
			runs: { job1234567: redMain(704) },
			closed: [{ number: 9, closedAt: '2026-12-15T11:00:00Z', body: 'job: ci fast went red' }]
		});
		await runRedCi(w.deps);
		expect(w.filed).toHaveLength(1);
	});

	it('needs the test name, not only its file', () => {
		expect(namesTest('`src/core/haze.test.ts` broke', TEST)).toBe(false);
		expect(namesTest('src/core/haze.test.ts: "fades" flakes', TEST)).toBe(true);
		expect(namesTest('see src/core/haze.test.ts', 'src/core/haze.test.ts')).toBe(true);
		expect(namesTest('job: ci fast', 'job: ci fast')).toBe(false);
	});
});

describe('failedTestsIn', () => {
	it('reads Vitest FAIL headers out of a timestamped, coloured job log', () => {
		const log = [
			'2026-12-15T07:32:01.1234567Z \u001b[31mFAIL\u001b[39m  src/core/haze.test.ts > haze > fades 12ms',
			'2026-12-15T07:32:01.2Z  FAIL  src/core/haze.test.ts > haze > fades',
			'2026-12-15T07:32:02Z  FAIL  tools/x.test.ts',
			'2026-12-15T07:32:03Z ok'
		].join('\n');
		expect(failedTestsIn(log)).toEqual(['src/core/haze.test.ts > haze > fades', 'tools/x.test.ts']);
	});
});

describe('the REST adapter (redDeps), with fetch stubbed', () => {
	const bot = { login: 'robotech-runner[bot]' };
	const stranger = { login: 'stranger' };
	const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

	/** Serves GitHub paths from a table keyed by path prefix. */
	function stub(routes: Record<string, unknown>) {
		vi.stubGlobal('fetch', async (url: string) => {
			const path = url.replace('https://api.github.com/repos/baldie/Robotech', '');
			const hit = Object.keys(routes).find((k) => path.startsWith(k));
			return json(hit ? routes[hit] : []);
		});
	}
	const base = {
		repo: REPO,
		now: () => NOW,
		log: () => {},
		mainCommits: async () => ({ headSha: 'h', commits: [] }),
		checkRuns: async () => [],
		listOpenPrs: async () => []
	};
	afterEach(() => vi.unstubAllGlobals());

	it('ignores a stranger run marker in a bug body or a comment', async () => {
		stub({
			'/issues?labels=bug&state=all': [
				{ number: 1, user: stranger, body: '<!-- red-ci-run: 11 -->' },
				{ number: 2, user: bot, body: '<!-- red-ci-run: 12 -->' }
			],
			'/issues/comments': [
				{ user: stranger, body: '<!-- red-ci-run: 13 -->' },
				{ user: bot, body: '<!-- red-ci-run: 14 -->' }
			]
		});
		const got = await redDeps(base, 't').reportedRuns(new Date(NOW.getTime() - 86_400_000));
		expect([...got].sort()).toEqual([12, 14]);
	});

	it('ignores an open bug a stranger filed', async () => {
		stub({
			'/issues?labels=bug&state=open': [
				{ number: 5, user: stranger, body: testMarker(TEST) },
				{ number: 6, user: bot, body: testMarker('other.test.ts > a') }
			]
		});
		const got = await redDeps(base, 't').openRedBugs();
		expect(got.map((b) => b.number)).toEqual([6]);
	});

	it('reads closed bugs from the bot and the owner, never a stranger', async () => {
		stub({
			'/issues?labels=bug&state=closed': [
				{ number: 1, user: stranger, body: TEST, closed_at: '2026-12-15T10:00:00Z' },
				{ number: 2, user: bot, body: TEST, closed_at: '2026-12-15T10:00:00Z' },
				{ number: 3, user: { login: 'baldie' }, body: TEST, closed_at: '2026-12-15T10:00:00Z' },
				{ number: 4, user: bot, body: TEST, closed_at: '2026-12-15T10:00:00Z', pull_request: {} }
			]
		});
		const got = await redDeps(base, 't').closedBugs(new Date(NOW.getTime() - 86_400_000));
		expect(got.map((b) => b.number)).toEqual([2, 3]);
		expect(got[0]!.closedAt).toBe('2026-12-15T10:00:00Z');
	});

	it('still knows a run commented on an open bug before the window', async () => {
		stub({
			'/issues?labels=bug&state=open': [{ number: 6, user: bot, body: testMarker(TEST) }],
			'/issues/6/comments': [{ user: bot, body: '<!-- red-ci-run: 99 -->' }]
		});
		const got = await redDeps(base, 't').reportedRuns(new Date(NOW.getTime() - 86_400_000));
		expect(got.has(99)).toBe(true);
	});

	it('lists main ci.yml push runs for the window, 100 to a page (#3752)', async () => {
		const since = new Date(NOW.getTime() - 86_400_000);
		const seenUrls: string[] = [];
		const page1 = Array.from({ length: 100 }, (_, i) => ({
			id: 1000 + i,
			head_sha: `sha${String(i).padStart(3, '0')}`,
			status: 'completed',
			conclusion: 'success',
			run_attempt: 1,
			event: 'push',
			head_branch: 'main',
			path: '.github/workflows/ci.yml',
			updated_at: '2026-12-15T08:00:00Z'
		}));
		const page2 = [
			{
				id: 2000,
				head_sha: 'sha100',
				status: 'completed',
				conclusion: 'failure',
				run_attempt: 2,
				event: 'push',
				head_branch: 'main',
				path: '.github/workflows/ci.yml'
			}
		];
		vi.stubGlobal('fetch', async (url: string) => {
			seenUrls.push(url);
			if (url.endsWith('&page=1')) return json({ workflow_runs: page1 });
			if (url.endsWith('&page=2')) return json({ workflow_runs: page2 });
			return json({ workflow_runs: [] });
		});
		const got = await redDeps(base, 't').mainCiRuns!(since);
		expect(got).toHaveLength(101);
		expect(got[0]).toEqual({
			id: 1000,
			headSha: 'sha000',
			status: 'completed',
			conclusion: 'success',
			runAttempt: 1,
			event: 'push',
			headBranch: 'main',
			path: '.github/workflows/ci.yml',
			updatedAt: '2026-12-15T08:00:00Z'
		});
		expect(got[100]).toMatchObject({
			id: 2000,
			headSha: 'sha100',
			status: 'completed',
			conclusion: 'failure',
			runAttempt: 2
		});
		const expectedCreated = encodeURIComponent(`>=${since.toISOString()}`);
		expect(seenUrls).toEqual([
			`https://api.github.com/repos/${REPO}/actions/workflows/ci.yml/runs?branch=main&event=push&created=${expectedCreated}&per_page=100&page=1`,
			`https://api.github.com/repos/${REPO}/actions/workflows/ci.yml/runs?branch=main&event=push&created=${expectedCreated}&per_page=100&page=2`
		]);
	});
});

describe('a run split across the cap', () => {
	it('is not marked reported when its new tests wait, so they are filed next sweep', async () => {
		const shas = ['a1', 'a2', 'a3'].map((x) => `${x}88888888`);
		const w = fake({
			commits: shas.map((sha, i) => ({ ...commit(sha), parents: [shas[i + 1] ?? 'p'] })),
			runs: Object.fromEntries(shas.map((sha, i) => [sha, redMain(560 + i)])),
			bugs: [{ number: 42, body: testMarker('known.test.ts > a') }]
		});
		// Oldest merge first: a3 and a2 file; a1 fails a known test and a new one.
		w.deps.failedTests = async (job) =>
			job.detailsUrl?.includes('/runs/560/')
				? ['known.test.ts > a', 'new.test.ts > b']
				: [`${job.id}.test.ts > t`];
		await runRedCi(w.deps);
		expect(w.filed).toHaveLength(MAX_FILINGS);
		expect(w.comments).toHaveLength(0);
	});
});

// --- Holding merges on a red main (#1678) ----------------------------------

describe('failingRun and redBugFor (#1678)', () => {
	const failing = (keys: string[]) => keys;
	it('lists every failing test of the latest red ci, past the filing cap of five', async () => {
		const runs = [
			check('ci', 'failure', 7),
			check('ci fast', 'failure', 7),
			check('ci build', 'success', 7)
		];
		const names = [
			'a.test.ts > 1',
			'b.test.ts > 2',
			'c.test.ts > 3',
			'd.test.ts > 4',
			'e.test.ts > 5',
			'f.test.ts > 6'
		];
		const run = await failingRun(
			runs,
			async () => failing(names),
			() => {}
		);
		expect(run?.runId).toBe(7);
		expect(run?.keys).toEqual(names);
	});
	it('is null for a green, running or only-cancelled ci', async () => {
		const none = async () => [];
		expect(await failingRun([check('ci', 'success', 7)], none, () => {})).toBeNull();
		expect(await failingRun([check('ci', null, 7, 'in_progress')], none, () => {})).toBeNull();
		expect(
			await failingRun(
				[check('ci', 'failure', 7), check('ci fast', 'cancelled', 7)],
				none,
				() => {}
			)
		).toBeNull();
	});
	it('keys a failed part with no readable log by its job name', async () => {
		const runs = [check('ci', 'failure', 7), check('ci build', 'failure', 7)];
		const run = await failingRun(
			runs,
			async () => {
				throw new Error('403');
			},
			() => {}
		);
		expect(run?.keys).toEqual(['job: ci build']);
	});

	const bug = (number: number, keys: string[]) => ({
		number,
		body: `Red.\n${keys.map(testMarker).join('\n')}`
	});
	it('names the open red bug when every failing test is one it names', () => {
		const bugs = [bug(1670, ['job: ci build', TEST, 'x.test.ts > y'])];
		expect(redBugFor([TEST], bugs)).toBe(1670);
		expect(redBugFor([TEST, 'job: ci build'], bugs)).toBe(1670);
	});
	it('is null when any failure is the PR’s own, or there are none', () => {
		const bugs = [bug(1670, [TEST])];
		expect(redBugFor([TEST, 'src/own.test.ts > mine'], bugs)).toBeNull();
		expect(redBugFor(['job: ci lint'], bugs)).toBeNull();
		expect(redBugFor([], bugs)).toBeNull();
		expect(redBugFor([TEST], [])).toBeNull();
	});
	it('reads a test named only in prose as not named: a marker is the bug’s own record', () => {
		expect(redBugFor([TEST], [{ number: 9, body: `Fails: ${TEST}` }])).toBeNull();
	});
});

describe('a red visual on main (#2620)', () => {
	const SHOT = 'visual 2/3 > flight-open';
	const redVisual = (runId: number) => [
		check('ci', 'success', runId),
		check('visual', 'failure', runId),
		check('visual 1/3', 'success', runId),
		check('visual 2/3', 'failure', runId)
	];

	it('files one bug naming the merge, run and shot', async () => {
		const w = fake({
			commits: [commit('vis1111111')],
			runs: { vis1111111: redVisual(700) },
			shots: { 'visual 2/3': ['flight-open'] }
		});
		await runRedCi(w.deps);
		expect(w.filed).toHaveLength(1);
		const { title, body } = w.filed[0]!;
		expect(title).toContain('Red visual on main');
		expect(title).toContain(SHOT);
		expect(body).toContain('vis1111');
		expect(body).toContain('/actions/runs/700');
		expect(body).toContain(testMarker(SHOT));
		expect(body).toContain(visualRunMarker(700));
	});

	it('keys on the job when the log names no shot', async () => {
		const w = fake({ commits: [commit('vis2222222')], runs: { vis2222222: redVisual(701) } });
		await runRedCi(w.deps);
		expect(w.filed[0]!.body).toContain(testMarker('job: visual 2/3'));
	});

	it('comments on the open bug for a repeat, on main and on a PR', async () => {
		const w = fake({
			commits: [commit('vis3333333')],
			prs: [{ number: 7, draft: false, headSha: 'pr7sha', headRepo: REPO }],
			runs: { vis3333333: redVisual(702), pr7sha: redVisual(703) },
			shots: { 'visual 2/3': ['flight-open'] },
			bugs: [{ number: 42, body: testMarker(SHOT) }]
		});
		await runRedCi(w.deps);
		expect(w.filed).toHaveLength(0);
		expect(w.comments.map((c) => c.n)).toEqual([42, 42]);
		expect(w.comments[1]!.body).toContain('#7');
	});

	it('files nothing for a cancelled visual run', async () => {
		const w = fake({
			commits: [commit('vis4444444')],
			runs: { vis4444444: [check('visual', 'failure', 704), check('visual 1/3', 'cancelled', 704)] }
		});
		await runRedCi(w.deps);
		expect(w.filed).toHaveLength(0);
	});

	it('reports a run once, and a ci report of the same run id does not hide it', async () => {
		const w = fake({
			commits: [commit('vis5555555')],
			runs: {
				vis5555555: [
					...redVisual(705),
					check('ci', 'failure', 705),
					check('ci fast', 'failure', 705)
				]
			},
			tests: { 'ci fast': [TEST] },
			shots: { 'visual 2/3': ['flight-open'] }
		});
		await runRedCi(w.deps);
		expect(w.filed).toHaveLength(2);
		w.deps.reportedRuns = async () => new Set([705, -705]);
		await runRedCi(w.deps);
		expect(w.filed).toHaveLength(2);
	});

	it('leaves ci red as it was, and reads shots from a log', () => {
		expect(trustedRunIds([{ login: 'github-actions[bot]', body: visualRunMarker(9) }])).toEqual([
			-9
		]);
		expect(
			failedShotsIn('2026-12-22T01:00:00.1Z FAIL flight-open: worst block 90/255\n  diff: x')
		).toEqual(['flight-open']);
	});
	it('reads shadow moments from the shadows job log', () => {
		const log = [
			'2026-12-22T01:00:00.1Z shadows flight-open: 0 uncast of 40 meshes (12 s)',
			'2026-12-22T01:00:01.1Z uncast: "Door 7" (view 2) in flight-open, bunker-stair',
			'2026-12-22T01:00:02.1Z kitchen: a texture still loading after 60 s, so not audited',
			'2026-12-22T01:00:03.1Z Error: shadows beacon: the capture failed'
		].join('\n');
		expect(failedShotsIn(log)).toEqual(['flight-open', 'bunker-stair', 'kitchen', 'beacon']);
		expect(failedShotsIn('shadows kitchen: 0 uncast of 9 meshes (3 s)')).toEqual([]);
	});
});

describe("one read of a commit's check runs per pass (#2975)", () => {
	const pr = (number: number, headSha: string): OpenPr => ({
		number,
		draft: false,
		headSha,
		headRepo: REPO
	});
	/** Counts the check-run reads per commit; `fail` makes that many first reads of a commit throw. */
	const counted = (w: ReturnType<typeof fake>, fail: Record<string, number> = {}) => {
		const reads: Record<string, number> = {};
		const read = w.deps.checkRuns;
		w.deps.checkRuns = async (sha) => {
			reads[sha] = (reads[sha] ?? 0) + 1;
			if (reads[sha] <= (fail[sha] ?? 0)) throw new Error('check runs 502');
			return read(sha);
		};
		return reads;
	};
	const both = (runId: number) => [
		check('ci', 'failure', runId),
		check('ci fast', 'failure', runId),
		check('visual', 'failure', runId),
		check('visual 2/3', 'failure', runId)
	];
	const green = () => [check('ci', 'success', 800), check('visual', 'success', 800)];
	const world = () =>
		fake({
			commits: [
				{ ...commit('main000003'), parents: ['main000002'] },
				{ ...commit('main000002'), parents: ['main000001'] },
				commit('main000001')
			],
			prs: [pr(7, 'pr7sha'), pr(8, 'pr8sha')],
			runs: {
				main000001: green(),
				main000002: both(801),
				main000003: both(802),
				pr7sha: both(803),
				pr8sha: green()
			},
			tests: { 'ci fast': [TEST] },
			shots: { 'visual 2/3': ['deck'] }
		});

	it('reads each main commit and PR head once, for ci and visual both', async () => {
		const w = world();
		const reads = counted(w);
		await runRedCi(w.deps);
		expect(reads).toEqual({
			main000001: 1,
			main000002: 1,
			main000003: 1,
			pr7sha: 1,
			pr8sha: 1
		});
	});

	it('files and comments the same reports, in the same order, as with two reads', async () => {
		const w = world();
		const actions = await runRedCi(w.deps);
		// `ci` over all of main, then `visual` over all of main, then the PRs.
		expect(actions).toEqual([
			{ kind: 'filed', bug: 901, runId: 801 },
			{ kind: 'commented', bug: 901, runId: 802 },
			{ kind: 'filed', bug: 902, runId: 801 },
			{ kind: 'commented', bug: 902, runId: 802 },
			{ kind: 'commented', bug: 901, runId: 803 },
			{ kind: 'commented', bug: 902, runId: 803 }
		]);
		expect(w.filed.map((f) => f.title)).toEqual([
			`Red ci on main: ${TEST} at main000`,
			'Red visual on main: visual 2/3 > deck at main000'
		]);
	});

	it('reads again after a failed read, so one bad answer does not hide the other check', async () => {
		const w = world();
		const reads = counted(w, { main000002: 1 });
		const actions = await runRedCi(w.deps);
		expect(reads['main000002']).toBe(2);
		expect(actions).toContainEqual({ kind: 'filed', bug: 902, runId: 801 });
	});

	it('keeps nothing for the next pass, and leaves the reads it was given alone', async () => {
		const w = world();
		const reads = counted(w);
		const given = w.deps.checkRuns;
		await runRedCi(w.deps);
		await runRedCi(w.deps);
		expect(reads['main000001']).toBe(2);
		expect(w.deps.checkRuns).toBe(given);
		await w.deps.checkRuns('main000001');
		await w.deps.checkRuns('main000001');
		expect(reads['main000001']).toBe(4);
	});
});

describe('skipping per-commit check runs for green main merges (#3752)', () => {
	const ciRun = (
		id: number,
		headSha: string,
		status: string,
		conclusion: string | null,
		extra: Partial<MainCiRun> = {}
	): MainCiRun => ({
		id,
		headSha,
		status,
		conclusion,
		event: 'push',
		headBranch: 'main',
		path: '.github/workflows/ci.yml',
		...extra
	});

	it('marks only commits whose latest main ci.yml push run completed with success', () => {
		const runs: MainCiRun[] = [
			ciRun(1, 'green-one', 'completed', 'success'),
			ciRun(2, 'red-one', 'completed', 'failure'),
			ciRun(3, 'cancelled-one', 'completed', 'cancelled'),
			ciRun(4, 'running-one', 'in_progress', null),
			ciRun(5, 'queued-one', 'queued', null),
			ciRun(6, 'skipped-one', 'completed', 'skipped'),
			// Older success superseded by newer failure -> not green.
			ciRun(7, 'regressed', 'completed', 'success'),
			ciRun(8, 'regressed', 'completed', 'failure'),
			// Older failure superseded by newer success -> green.
			ciRun(9, 'recovered', 'completed', 'failure'),
			ciRun(10, 'recovered', 'completed', 'success'),
			// Same run id, newer attempt succeeded -> green; newer attempt failed -> not green.
			ciRun(11, 'rerun-green', 'completed', 'failure', { runAttempt: 1 }),
			ciRun(11, 'rerun-green', 'completed', 'success', { runAttempt: 2 }),
			ciRun(12, 'rerun-red', 'completed', 'success', { runAttempt: 1 }),
			ciRun(12, 'rerun-red', 'completed', 'failure', { runAttempt: 2 }),
			// Non-push, non-main or other workflow -> ignored.
			ciRun(13, 'pr-event', 'completed', 'success', { event: 'pull_request' }),
			ciRun(14, 'other-branch', 'completed', 'success', { headBranch: 'issue-1' }),
			ciRun(15, 'other-workflow', 'completed', 'success', { path: '.github/workflows/perf.yml' })
		];
		expect([...greenMainShas(runs)].sort()).toEqual(['green-one', 'recovered', 'rerun-green']);
	});

	it('skips green merges, while still reading red ci, red visual, cancelled, unfinished and missing merges', async () => {
		const shas = [
			'm_missing',
			'm_running',
			'm_cancel',
			'm_red_vis',
			'm_red_ci',
			'm_green_2',
			'm_green_1'
		];
		const commits = shas.map((sha, i) => ({ ...commit(sha), parents: [shas[i + 1] ?? 'base'] }));
		const w = fake({
			commits,
			mainCiRuns: [
				ciRun(901, 'm_green_1', 'completed', 'success'),
				ciRun(902, 'm_green_2', 'completed', 'success'),
				ciRun(903, 'm_red_ci', 'completed', 'failure'),
				ciRun(904, 'm_red_vis', 'completed', 'failure'),
				ciRun(905, 'm_cancel', 'completed', 'cancelled'),
				ciRun(906, 'm_running', 'in_progress', null)
				// m_missing is intentionally absent from the list.
			],
			prs: [{ number: 7, draft: false, headSha: 'm_green_1', headRepo: REPO }],
			runs: {
				m_green_1: [check('ci', 'success', 901), check('visual', 'success', 901)],
				m_green_2: [check('ci', 'success', 902), check('visual', 'success', 902)],
				m_red_ci: redMain(903),
				m_red_vis: [
					check('ci', 'success', 904),
					check('visual', 'failure', 904),
					check('visual 2/3', 'failure', 904)
				],
				m_cancel: [check('ci', 'cancelled', 905), check('visual', 'cancelled', 905)],
				m_running: [check('ci', null, 906, 'in_progress')],
				m_missing: [
					check('ci', 'failure', 907),
					check('ci fast', 'failure', 907),
					check('visual', 'success', 907)
				]
			},
			tests: { 'ci fast': [TEST] },
			shots: { 'visual 2/3': ['deck'] }
		});
		const reads: Record<string, number> = {};
		const read = w.deps.checkRuns;
		w.deps.checkRuns = async (sha) => {
			reads[sha] = (reads[sha] ?? 0) + 1;
			return read(sha);
		};

		const actions = await runRedCi(w.deps);

		// m_green_2 was never read; m_green_1 was read only because PR #7 shares its headSha.
		expect(reads).toEqual({
			m_red_ci: 1,
			m_red_vis: 1,
			m_cancel: 1,
			m_running: 1,
			m_missing: 1,
			m_green_1: 1
		});
		expect(reads['m_green_2']).toBeUndefined();
		// Same red reports filed/commented for ci (m_red_ci + m_missing) and visual (m_red_vis).
		expect(actions).toEqual([
			{ kind: 'filed', bug: 901, runId: 903 },
			{ kind: 'commented', bug: 901, runId: 907 },
			{ kind: 'filed', bug: 902, runId: 904 }
		]);
	});

	it('falls back to per-commit check-run reads when listing main ci.yml runs fails', async () => {
		const commits = [
			{ ...commit('fb_red_vis'), parents: ['fb_red_ci'] },
			{ ...commit('fb_red_ci'), parents: ['fb_green'] },
			commit('fb_green')
		];
		const w = fake({
			commits,
			mainCiRuns: async () => {
				throw new Error('GET /actions/workflows/ci.yml/runs: 502');
			},
			runs: {
				fb_green: [check('ci', 'success', 910), check('visual', 'success', 910)],
				fb_red_ci: redMain(911),
				fb_red_vis: [
					check('ci', 'success', 912),
					check('visual', 'failure', 912),
					check('visual 2/3', 'failure', 912)
				]
			},
			tests: { 'ci fast': [TEST] },
			shots: { 'visual 2/3': ['deck'] }
		});
		const reads: Record<string, number> = {};
		const read = w.deps.checkRuns;
		w.deps.checkRuns = async (sha) => {
			reads[sha] = (reads[sha] ?? 0) + 1;
			return read(sha);
		};

		const actions = await runRedCi(w.deps);

		expect(reads).toEqual({ fb_green: 1, fb_red_ci: 1, fb_red_vis: 1 });
		expect(actions).toEqual([
			{ kind: 'filed', bug: 901, runId: 911 },
			{ kind: 'filed', bug: 902, runId: 912 }
		]);
		expect(w.logs.some((l) => l.includes('502'))).toBe(true);
	});
});

describe('skipping merges whose ci run finished hours ago (#3929)', () => {
	const HOUR = 3_600_000;
	const hoursAgo = (h: number) => new Date(NOW.getTime() - h * HOUR).toISOString();
	const run = (
		id: number,
		headSha: string,
		conclusion: string | null,
		updatedAt?: string,
		extra: Partial<MainCiRun> = {}
	): MainCiRun => ({
		id,
		headSha,
		status: conclusion === null ? 'in_progress' : 'completed',
		conclusion,
		event: 'push',
		headBranch: 'main',
		path: '.github/workflows/ci.yml',
		...(updatedAt === undefined ? {} : { updatedAt }),
		...extra
	});
	/** Runs the pass over `shas` (oldest first), each with a red `ci fast`; returns the shas read. */
	async function pass(shas: string[], mainCiRuns: World['mainCiRuns']) {
		const newest = [...shas].reverse();
		const w = fake({
			commits: newest.map((sha, i) => ({ ...commit(sha), parents: [newest[i + 1] ?? 'base'] })),
			...(mainCiRuns === undefined ? {} : { mainCiRuns }),
			runs: Object.fromEntries(shas.map((sha, i) => [sha, redMain(700 + i)])),
			tests: { 'ci fast': [TEST] }
		});
		const read: string[] = [];
		const checkRuns = w.deps.checkRuns;
		w.deps.checkRuns = async (sha) => {
			read.push(sha);
			return checkRuns(sha);
		};
		const actions = await runRedCi(w.deps);
		return { read, actions, logs: w.logs };
	}

	it('does not read a cancelled or failed run finished 4 hours ago', async () => {
		const got = await pass(
			['old_cancel', 'old_red'],
			[
				run(700, 'old_cancel', 'cancelled', hoursAgo(4)),
				run(701, 'old_red', 'failure', hoursAgo(4))
			]
		);
		expect(got.read).toEqual([]);
		expect(got.actions).toEqual([]);
	});

	it('reads a cancelled run finished 1 hour ago and files the red job in it', async () => {
		const got = await pass(['new_cancel'], [run(700, 'new_cancel', 'cancelled', hoursAgo(1))]);
		expect(got.read).toEqual(['new_cancel']);
		expect(got.actions).toEqual([{ kind: 'filed', bug: 901, runId: 700 }]);
	});

	it('reads an old run again once it is re-run, running or finished', async () => {
		const got = await pass(
			['rerunning', 'rerun_done'],
			[
				run(700, 'rerunning', 'cancelled', hoursAgo(9), { runAttempt: 1 }),
				run(700, 'rerunning', null, hoursAgo(9), { runAttempt: 2 }),
				run(701, 'rerun_done', 'failure', hoursAgo(0.5), { runAttempt: 2 })
			]
		);
		expect(got.read).toEqual(['rerunning', 'rerun_done']);
	});

	it('reads a merge missing from the list, or with no readable time', async () => {
		const got = await pass(
			['missing', 'no_time', 'bad_time'],
			[run(701, 'no_time', 'cancelled'), run(702, 'bad_time', 'cancelled', 'soon')]
		);
		expect(got.read).toEqual(['missing', 'no_time', 'bad_time']);
	});

	it('reads a run finished exactly 3 hours ago, and not one a second older', async () => {
		const got = await pass(
			['at_limit', 'past_limit'],
			[
				run(700, 'at_limit', 'cancelled', hoursAgo(3)),
				run(701, 'past_limit', 'cancelled', hoursAgo(3 + 1 / 3600))
			]
		);
		expect(got.read).toEqual(['at_limit']);
	});

	it('reads every merge when the run list cannot be read', async () => {
		const got = await pass(['a', 'b'], async () => {
			throw new Error('502');
		});
		expect(got.read).toEqual(['a', 'b']);
		expect(got.logs.some((l) => l.includes('502'))).toBe(true);
	});
});
