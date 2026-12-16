import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	MAX_FILINGS,
	code,
	failedTestsIn,
	redDeps,
	firstParentChain,
	runRedCi,
	testMarker,
	trustedRunIds,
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
	runs?: Record<string, CheckRun[]>;
	prs?: OpenPr[];
	tests?: Record<string, string[]>;
	reported?: number[];
	bugs?: { number: number; body: string }[];
}

function fake(w: World) {
	const filed: { title: string; body: string }[] = [];
	const comments: { n: number; body: string }[] = [];
	const bugs = [...(w.bugs ?? [])];
	const deps: RedDeps = {
		repo: REPO,
		now: () => NOW,
		log: () => {},
		mainCommits: async () => ({ headSha: w.commits?.[0]?.sha ?? 'h', commits: w.commits ?? [] }),
		checkRuns: async (sha) => w.runs?.[sha] ?? [],
		listOpenPrs: async () => w.prs ?? [],
		failedTests: async (job) => w.tests?.[job.name] ?? [],
		reportedRuns: async () => new Set(w.reported ?? []),
		openRedBugs: async () => bugs,
		fileBug: async (title, body) => {
			filed.push({ title, body });
			bugs.push({ number: 900 + filed.length, body });
			return 900 + filed.length;
		},
		comment: async (n, body) => {
			comments.push({ n, body });
		}
	};
	return { deps, filed, comments };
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

	it('still knows a run commented on an open bug before the window', async () => {
		stub({
			'/issues?labels=bug&state=open': [{ number: 6, user: bot, body: testMarker(TEST) }],
			'/issues/6/comments': [{ user: bot, body: '<!-- red-ci-run: 99 -->' }]
		});
		const got = await redDeps(base, 't').reportedRuns(new Date(NOW.getTime() - 86_400_000));
		expect(got.has(99)).toBe(true);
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
