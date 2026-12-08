import { describe, expect, it } from 'vitest';
import { parseArgs, planStatus, setReviewStatus, type ReviewApi } from './review-status.ts';

const HEAD = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';

describe('parseArgs', () => {
	it('reads a success with the reviewed SHA and a description', () => {
		expect(
			parseArgs(['123', 'success', '--sha', HEAD, '-m', 'No Critical or Important findings'])
		).toEqual({
			pr: 123,
			state: 'success',
			sha: HEAD,
			description: 'No Critical or Important findings'
		});
	});

	it('takes an optional link to the review', () => {
		const a = parseArgs(['7', 'failure', '-m', '2 Important', '--url', 'https://x/y']);
		expect(a).toMatchObject({ pr: 7, state: 'failure', url: 'https://x/y' });
	});

	it.each([
		[[], /usage/],
		[['12'], /usage/],
		[['abc', 'success', '-m', 'x'], /pull request number/],
		[['12', 'approved', '-m', 'x'], /success, failure or pending/],
		[['12', 'failure'], /description/],
		[['12', 'success', '-m', 'clean'], /--sha/],
		[['12', 'failure', '-m', 'x', '--bogus'], /unknown/]
	])('rejects %j', (argv, msg) => {
		const a = parseArgs(argv);
		expect('error' in a && a.error).toMatch(msg);
	});

	it('lets pending go without a description', () => {
		expect(parseArgs(['12', 'pending'])).toEqual({ pr: 12, state: 'pending' });
	});
});

describe('planStatus', () => {
	it('posts on the head SHA under the `review` context', () => {
		expect(planStatus({ pr: 5, state: 'success', sha: HEAD, description: 'clean' }, HEAD)).toEqual({
			ok: true,
			sha: HEAD,
			body: { state: 'success', context: 'review', description: 'clean' }
		});
	});

	it('accepts an abbreviated reviewed SHA', () => {
		const p = planStatus(
			{ pr: 5, state: 'success', sha: HEAD.slice(0, 7), description: 'x' },
			HEAD
		);
		expect(p.ok).toBe(true);
	});

	it('refuses when the PR moved past the reviewed SHA', () => {
		const p = planStatus(
			{ pr: 5, state: 'success', sha: 'ffffffffff', description: 'clean' },
			HEAD
		);
		expect(p).toMatchObject({ ok: false });
		expect(!p.ok && p.reason).toMatch(/moved/);
	});

	it('refuses an abbreviation too short to mean anything', () => {
		const p = planStatus({ pr: 5, state: 'success', sha: 'a1b', description: 'x' }, HEAD);
		expect(p.ok).toBe(false);
	});

	it('defaults failure to the head SHA', () => {
		const p = planStatus({ pr: 5, state: 'failure', description: '1 Critical' }, HEAD);
		expect(p).toMatchObject({ ok: true, sha: HEAD });
	});

	it('trims a description past GitHub’s 140 characters', () => {
		const p = planStatus({ pr: 5, state: 'failure', description: 'x'.repeat(300) }, HEAD);
		expect(p.ok && p.body.description!.length).toBe(140);
		expect(p.ok && p.body.description!.endsWith('…')).toBe(true);
	});

	it('carries the link through', () => {
		const p = planStatus({ pr: 5, state: 'failure', description: 'x', url: 'https://r' }, HEAD);
		expect(p.ok && p.body.target_url).toBe('https://r');
	});
});

describe('setReviewStatus', () => {
	function fakeApi(pull: { state: string; head: string; files?: string[]; changed?: number }) {
		const files = pull.files ?? ['src/a.ts'];
		const posted: { sha: string; body: unknown }[] = [];
		const api: ReviewApi = {
			getPull: async () => ({
				state: pull.state,
				head: { sha: pull.head },
				changed_files: pull.changed ?? files.length
			}),
			listFiles: async () => [files.map((filename) => ({ filename }))],
			postStatus: async (sha, body) => {
				posted.push({ sha, body });
			}
		};
		return { api, posted };
	}

	it('posts the status for an open PR', async () => {
		const { api, posted } = fakeApi({ state: 'open', head: HEAD });
		const msg = await setReviewStatus(
			{ pr: 9, state: 'success', sha: HEAD, description: 'clean' },
			api
		);
		expect(posted).toEqual([
			{ sha: HEAD, body: { state: 'success', context: 'review', description: 'clean' } }
		]);
		expect(msg).toMatch(/review = success on #9 at a1b2c3d/);
	});

	it('posts nothing on a closed PR', async () => {
		const { api, posted } = fakeApi({ state: 'closed', head: HEAD });
		await expect(
			setReviewStatus({ pr: 9, state: 'failure', description: 'x' }, api)
		).rejects.toThrow(/closed/);
		expect(posted).toEqual([]);
	});

	it('posts nothing when the head moved', async () => {
		const { api, posted } = fakeApi({ state: 'open', head: HEAD });
		await expect(
			setReviewStatus({ pr: 9, state: 'success', sha: 'deadbeef', description: 'x' }, api)
		).rejects.toThrow(/moved/);
		expect(posted).toEqual([]);
	});

	// The workflow runs the PR's own copy of path-guard.yml, so a PR can switch
	// it off. `review` is the hard guard: it never passes a guarded diff.
	it('refuses success on a PR that touches a guarded path', async () => {
		const { api, posted } = fakeApi({
			state: 'open',
			head: HEAD,
			files: ['src/a.ts', '.github/workflows/path-guard.yml']
		});
		await expect(
			setReviewStatus({ pr: 9, state: 'success', sha: HEAD, description: 'clean' }, api)
		).rejects.toThrow(/guarded.*\.github\/workflows\/path-guard\.yml.*David merges/s);
		expect(posted).toEqual([]);
	});

	it('refuses success when the file list is truncated', async () => {
		const { api, posted } = fakeApi({ state: 'open', head: HEAD, changed: 3001 });
		await expect(
			setReviewStatus({ pr: 9, state: 'success', sha: HEAD, description: 'clean' }, api)
		).rejects.toThrow(/1 of 3001/);
		expect(posted).toEqual([]);
	});

	it('still posts failure on a guarded PR', async () => {
		const { api, posted } = fakeApi({ state: 'open', head: HEAD, files: ['CLAUDE.md'] });
		await setReviewStatus({ pr: 9, state: 'failure', description: '1 Important' }, api);
		expect(posted).toHaveLength(1);
	});
});
