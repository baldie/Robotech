import { afterEach, describe, expect, it, vi } from 'vitest';
import { callKind, countCalls } from './github-calls.ts';
import { githubDeps } from './merge-sweep.ts';
import { patientFetch } from './rate-limit.ts';
import { redDeps } from './red-main.ts';

const API = 'https://api.github.com/repos/baldie/Robotech';
const SHA = 'a'.repeat(40);
const answer = (body: unknown, headers: Record<string, string> = {}): Response =>
	new Response(JSON.stringify(body), { headers });

afterEach(() => vi.unstubAllGlobals());

describe('callKind (#2975)', () => {
	it.each([
		['GET', `${API}/pulls?state=open&per_page=100&page=2`, 'pulls'],
		['GET', `${API}/pulls/12/files?per_page=100&page=1`, 'pulls/N/files'],
		['GET', `${API}/commits/${SHA}/check-runs?per_page=100&page=1`, 'commits/SHA/check-runs'],
		['GET', `${API}/commits/main`, 'commits/main'],
		['GET', `${API}/compare/main...${SHA}`, 'compare'],
		['PUT', `${API}/pulls/12/merge`, 'PUT pulls/N/merge'],
		['DELETE', `${API}/git/refs/heads/batch/abc1234-1-2`, 'DELETE git/refs/heads/REF']
	])('%s %s is %s', (method, url, kind) => expect(callKind(method, url)).toBe(kind));
});

describe('countCalls (#2975)', () => {
	it('prints one line by kind, most calls first, with repeats and the last quota seen', async () => {
		let used = 810;
		const calls = countCalls(async () =>
			answer([], { 'x-ratelimit-used': String(++used), 'x-ratelimit-limit': '5000' })
		);
		await calls.send(`${API}/pulls?page=1`, {});
		await calls.send(`${API}/issues/1/comments`, {});
		await calls.send(`${API}/issues/2/comments`, {});
		await calls.send(`${API}/issues/1/comments`, {});
		await calls.send(`${API}/issues/1/comments`, { method: 'POST' });
		expect(calls.line()).toBe(
			'GitHub calls: 5 (1 repeat reads); 3 issues/N/comments (1), 1 POST issues/N/comments, 1 pulls; x-ratelimit-used 815 of 5000'
		);
	});

	it('keeps the last quota seen when an answer carries none, as a job log does', async () => {
		const answers = [answer([], { 'x-ratelimit-used': '7' }), answer([])];
		const calls = countCalls(async () => answers.shift()!);
		expect(calls.line()).toBe('GitHub calls: 0 (0 repeat reads); x-ratelimit-used not seen');
		await calls.send(`${API}/pulls`, {});
		await calls.send(`${API}/actions/jobs/5/logs`, {});
		expect(calls.line()).toContain('x-ratelimit-used 7');
	});

	it('counts a call that fails, and passes the failure on', async () => {
		const calls = countCalls(() => Promise.reject(new Error('reset')));
		await expect(calls.send(`${API}/pulls`, {})).rejects.toThrow('reset');
		expect(calls.line()).toContain('1 pulls');
	});

	it('counts both tries when a refused request is sent again', async () => {
		const refused = new Response('', { status: 429, headers: { 'retry-after': '1' } });
		const answers = [refused, answer([])];
		const calls = countCalls(async () => answers.shift()!);
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await patientFetch(calls.send, async () => {})(`${API}/pulls`, {});
		vi.restoreAllMocks();
		expect(calls.line()).toContain('2 pulls (1)');
	});

	it("counts the sweep's reads and the red-ci pass's, with none past it", async () => {
		const past = vi.fn();
		vi.stubGlobal('fetch', past);
		const calls = countCalls(async () => answer([]));
		const deps = githubDeps('baldie/Robotech', 't', undefined, patientFetch(calls.send));
		await deps.listOpenPrs();
		await redDeps(deps, 't', false, calls.send).openRedBugs();
		expect(calls.line()).toContain('GitHub calls: 2 (0 repeat reads); 1 issues, 1 pulls;');
		expect(past).not.toHaveBeenCalled();
	});

	it("asks GitHub again each time a sweep reads a head's checks: merges need fresh ones", async () => {
		const calls = countCalls(async () => answer({ check_runs: [] }));
		const deps = githubDeps('baldie/Robotech', 't', undefined, patientFetch(calls.send));
		await deps.checkRuns('a'.repeat(40));
		await deps.checkRuns('a'.repeat(40));
		expect(calls.line()).toContain('GitHub calls: 2 (1 repeat reads)');
	});

	it('counts redDeps.mainCiRuns through send with none past it (#3752)', async () => {
		const past = vi.fn();
		vi.stubGlobal('fetch', past);
		const calls = countCalls(async () => answer({ workflow_runs: [] }));
		const deps = githubDeps('baldie/Robotech', 't', undefined, patientFetch(calls.send));
		await redDeps(deps, 't', false, calls.send).mainCiRuns!(new Date('2026-12-28T00:00:00Z'));
		expect(calls.line()).toContain('1 actions/workflows/ci.yml/runs');
		expect(past).not.toHaveBeenCalled();
	});
});
