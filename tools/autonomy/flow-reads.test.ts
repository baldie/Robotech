import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { gather, snapshot, type Http } from './flow-metrics.ts';
import { Kept, packJobs, readJobs, readTimeline, unpackJobs } from './flow-reads.ts';

const M = 60_000;
const CUT = Date.parse('2026-12-17T20:00:00Z');
const at = (minutesAgo: number): string => new Date(CUT - minutesAgo * M).toISOString();

const raw = (over: Record<string, unknown> = {}) => ({
	name: 'ci fast 1/2',
	status: 'completed',
	conclusion: 'success' as string | null,
	created_at: at(60),
	started_at: at(58) as string | null,
	completed_at: at(50) as string | null,
	runner_id: 7 as number | null,
	...over
});

describe('readJobs', () => {
	it('takes no start time from a job no machine picked up', () => {
		const queued = raw({
			status: 'queued',
			conclusion: null,
			started_at: at(60),
			completed_at: null,
			runner_id: null
		});
		const dropped = raw({ conclusion: 'cancelled', started_at: at(60), runner_id: 0 });
		expect(readJobs([queued, dropped]).map((j) => j.startedAt)).toEqual([null, null]);
	});

	it('leaves out skipped jobs and the copies a rerun lists of jobs it did not run', () => {
		const copy = raw({ created_at: at(30) });
		const jobs = readJobs([raw(), raw({ conclusion: 'skipped' }), copy, raw({ name: 'visual' })]);
		expect(jobs).toHaveLength(2);
		expect(jobs[1]!.check).toBe('visual');
	});

	it('packs and unpacks to the same jobs', () => {
		const jobs = readJobs([
			raw(),
			raw({ name: 'ci', conclusion: 'failure' }),
			raw({ name: 'visual' }),
			raw({ conclusion: 'cancelled', runner_id: 0 })
		]);
		expect(unpackJobs(JSON.parse(JSON.stringify(packJobs(jobs))))).toEqual(jobs);
	});
});

describe('readTimeline', () => {
	const said = (login: string, body: string) => ({
		event: 'commented',
		created_at: at(10),
		user: { login },
		body
	});
	const ref = (number: number, body: string) => ({
		event: 'cross-referenced',
		created_at: at(9),
		source: {
			issue: { number, body, created_at: at(9), labels: [], pull_request: {} }
		}
	});

	it('keeps labels, trusted words and verdicts, and only PRs that name the ticket as theirs', () => {
		const verdict = `Review of abcdef1: **Pass**.\n\n<!-- follow-up-done: tower-cloud run=rv-1 -->`;
		const t = readTimeline(12, [
			{ event: 'labeled', created_at: at(20), label: { name: 'held' } },
			said('baldie', 'after #9'),
			said('stranger', 'after #10'),
			said('stranger', verdict),
			said('baldie', verdict),
			ref(30, 'Part of #12'),
			ref(31, 'Closes #120, see #12')
		]);
		expect(t.labels).toEqual([{ at: CUT - 20 * M, name: 'held', on: true }]);
		expect(t.waitsOn).toEqual([{ number: 9, since: CUT - 10 * M }]);
		expect(t.verdicts).toEqual([{ at: CUT - 10 * M, sha7: 'abcdef1', verdict: 'pass' }]);
		expect(t.prs).toEqual([{ number: 30, at: CUT - 9 * M }]);
	});
});

describe('gather, step times', () => {
	let dir: string;
	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), 'flow-'));
	});
	afterEach(() => rmSync(dir, { recursive: true, force: true }));

	const SHA = 'c'.repeat(40);
	/** One open ticket being built, its open PR, a finished run and a pending one. */
	const github = (refuse: (path: string) => boolean = () => false, body = 'after #3') => {
		const asked: string[] = [];
		const http: Http = async (path) => {
			asked.push(path);
			if (refuse(path)) return { status: 404, headers: new Headers(), text: '{}' };
			const answer = (): unknown => {
				if (path.startsWith('/pulls?state=open'))
					return [
						{
							number: 9,
							head: { ref: 'issue-7', sha: SHA },
							body: 'Closes #7\n\nBuilt by: Opus (Opus tier)',
							created_at: at(70),
							updated_at: at(60),
							merged_at: null,
							closed_at: null,
							draft: false
						}
					];
				if (path === '/pulls/9') return { mergeable_state: 'blocked' };
				if (path.startsWith('/actions/workflows/ci.yml')) {
					const run = {
						head_branch: 'issue-7',
						head_sha: SHA,
						event: 'pull_request',
						created_at: at(69),
						updated_at: at(40)
					};
					const main = { head_branch: 'main', event: 'push', created_at: at(5) };
					return {
						workflow_runs: [
							{ ...run, id: 1, status: 'completed' },
							{ ...run, ...main, id: 2, status: 'pending' }
						]
					};
				}
				if (path.startsWith('/actions/workflows/')) return { workflow_runs: [] };
				if (path.startsWith('/actions/runs/1/jobs'))
					return { jobs: [raw({ name: 'ci' }), raw({ name: 'visual' })] };
				if (path.startsWith('/issues?state=open&per_page'))
					return [
						{
							number: 7,
							title: 'A ticket',
							body,
							user: { login: 'baldie' },
							created_at: at(200),
							updated_at: at(60),
							closed_at: null,
							state: 'open',
							labels: [{ name: 'task' }]
						}
					];
				if (path === '/issues/3') return { number: 3, closed_at: at(150), labels: [] };
				if (path.startsWith('/issues/7/timeline'))
					return [
						{ event: 'labeled', created_at: at(200), label: { name: 'task' } },
						{ event: 'labeled', created_at: at(120), label: { name: 'in-progress' } }
					];
				return [];
			};
			return { status: 200, headers: new Headers(), text: JSON.stringify(answer()) };
		};
		return { http, asked };
	};

	it('reads the steps, and a second run asks only for what can have changed', async () => {
		const file = join(dir, 'kept.json');
		const first = github();
		const inputs = await gather(first.http, CUT, () => CUT, file);
		const s = snapshot(inputs).steps!;
		expect(inputs.gaps).toEqual([]);
		expect(s.windows['h6']!.builderWait).toMatchObject({ p50: 30, n: 1 });
		expect(s.windows['h6']!.building).toMatchObject({ p50: 50, n: 1 });
		expect(s.windows['h6']!.machineWait).toMatchObject({ p50: 2, n: 2 });
		expect(s.now.heldRuns).toMatchObject({ n: 1, oldest: 5 });
		expect(s.now.mergeWait).toMatchObject({ n: 1, oldest: 50 });

		const again = github();
		const second = await gather(again.http, CUT, () => CUT, file);
		expect(JSON.stringify(second)).toBe(JSON.stringify(inputs));
		const repeats = /\/jobs|timeline|\/files|^\/issues\/3$/;
		expect(first.asked.filter((p) => repeats.test(p))).toHaveLength(5);
		expect(again.asked.filter((p) => repeats.test(p))).toEqual([]);
	});

	it('a ticket number that does not exist yet is unknown, never a gap in every run', async () => {
		const typo = github((p) => p === '/issues/99999', 'after #99999');
		const inputs = await gather(typo.http, CUT, () => CUT, join(dir, 'kept.json'));
		expect(inputs.gaps).toEqual([]);
		expect(snapshot(inputs).steps!.windows['h6']!.builderWait).toMatchObject({ n: 0, unknown: 1 });
	});

	it('a failed read is a gap and unknown, is not kept, and drops nothing kept before', async () => {
		const file = join(dir, 'kept.json');
		const old = new Kept({ 'jobs:99:1': [] });
		old.save(file, false);
		const broken = github((p) => p.includes('/runs/1/jobs') || p.includes('/issues/7/timeline'));
		const inputs = await gather(broken.http, CUT, () => CUT, file);
		const s = snapshot(inputs);
		expect(s.coverage.partial).toBe(true);
		expect(s.steps!.windows['h6']!.machineWait).toMatchObject({ n: 0, unknown: 1 });
		expect(s.steps!.now.prsUnplaced).toBe(1);
		expect(inputs.flow!.tickets).toEqual([]);
		const kept = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
		expect(Object.keys(kept)).toContain('jobs:99:1');
		expect(Object.keys(kept).filter((k) => /jobs:1:|timeline:7/.test(k))).toEqual([]);
	});
});
