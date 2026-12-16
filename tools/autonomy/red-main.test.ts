import { describe, expect, it } from 'vitest';
import { failedTestsIn, runRedCi, testMarker, type RedDeps } from './red-main.ts';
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
		mainCommits: async () => ({ headSha: 'h', commits: w.commits ?? [] }),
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
