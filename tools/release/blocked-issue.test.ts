import { describe, expect, it } from 'vitest';
import { blockedBody, syncBlockedIssue, type Failure, type IssueClient } from './blocked-issue.ts';

function fakeIssues() {
	const issues: { number: number; title: string; body: string; labels: string[]; open: boolean }[] =
		[];
	const comments: { number: number; body: string }[] = [];
	const gh: IssueClient = {
		async findOpen(label) {
			const i = issues.find((x) => x.open && x.labels.includes(label));
			return i ? { number: i.number } : null;
		},
		async create(title, body, labels) {
			issues.push({ number: issues.length + 1, title, body, labels, open: true });
			return issues.length;
		},
		async edit(n, title, body) {
			issues[n - 1]!.title = title;
			issues[n - 1]!.body = body;
		},
		async comment(n, body) {
			comments.push({ number: n, body });
		},
		async close(n) {
			issues[n - 1]!.open = false;
		}
	};
	return { gh, issues, comments };
}

const failure = (sha: string): Failure => ({
	ok: false,
	sha,
	url: 'https://robotech-abc.vercel.app',
	reason: 'The game did not report 30 rendered frames within 120s',
	errors: ['TypeError: x is undefined'],
	runUrl: 'https://github.com/baldie/Robotech/actions/runs/1'
});

describe('syncBlockedIssue', () => {
	it('first failure creates one issue labelled release-blocked', async () => {
		const f = fakeIssues();
		expect(await syncBlockedIssue(f.gh, failure('aaa'))).toBe('created');
		expect(f.issues).toHaveLength(1);
		expect(f.issues[0]!.labels).toEqual(['release-blocked']);
	});

	it("second failure edits that issue's body instead of creating another", async () => {
		const f = fakeIssues();
		await syncBlockedIssue(f.gh, failure('aaa'));
		expect(await syncBlockedIssue(f.gh, failure('bbb'))).toBe('updated');
		expect(f.issues).toHaveLength(1);
		expect(f.issues[0]!.body).toContain('bbb');
	});

	it('success closes the open issue with a comment naming the good commit', async () => {
		const f = fakeIssues();
		await syncBlockedIssue(f.gh, failure('aaa'));
		expect(await syncBlockedIssue(f.gh, { ok: true, sha: 'ccc' })).toBe('closed');
		expect(f.issues[0]!.open).toBe(false);
		expect(f.comments[0]!.body).toContain('ccc');
	});

	it('success with nothing open does nothing', async () => {
		const f = fakeIssues();
		expect(await syncBlockedIssue(f.gh, { ok: true, sha: 'ccc' })).toBe('none');
		expect(f.issues).toHaveLength(0);
	});
});

describe('blockedBody', () => {
	it('has the commit, URL, reason, run link, and errors in a fence, capped', () => {
		const body = blockedBody(
			{ ...failure('aaa'), errors: Array(2000).fill('e'.repeat(100)) },
			false
		);
		expect(body.length).toBeLessThan(60_000);
		expect(body).toContain('aaa');
		expect(body).toContain('https://robotech-abc.vercel.app');
		expect(body).toContain('did not report 30 rendered frames');
		expect(body).toContain('https://github.com/baldie/Robotech/actions/runs/1');
		expect(body).toMatch(/```[\s\S]*eeee[\s\S]*```/);
	});
	it('cannot be broken out of its fence by an error message', () => {
		const body = blockedBody({ ...failure('aaa'), errors: ['```\n@baldie injected'] }, false);
		expect(body).not.toContain('```\n@baldie');
	});
});

describe('blockedBody tells the truth about production', () => {
	it('says the build is already live while promotion is off', () => {
		const body = blockedBody(failure('aaa'), false);
		expect(body).toContain('already live');
		expect(body).not.toContain('Production stays on the last good build');
	});
	it('says production is held back once the gate promotes', () => {
		expect(blockedBody(failure('aaa'), true)).toContain('Production stays on the last good build');
	});
});

const promoteFailure = (sha: string): Failure => ({
	ok: false,
	stage: 'promote',
	sha,
	url: 'https://robotech-abc.vercel.app',
	reason: 'Vercel POST /v10/projects/prj/promote/dpl failed: 500 boom',
	errors: [],
	runUrl: 'https://github.com/baldie/Robotech/actions/runs/1'
});

describe('a failed promotion is reported as one, not as a failed boot check', () => {
	it('says the boot check passed and names the promotion error', () => {
		const body = blockedBody(promoteFailure('aaa'), true);
		expect(body).toContain(
			'Boot check passed; promotion to robocross.vercel.app failed: Vercel POST /v10/projects/prj/promote/dpl failed: 500 boom'
		);
		expect(body).not.toMatch(/failed its boot check/);
		expect(body).not.toContain('npm run release:boot-check');
	});

	it('titles a new issue as a promotion failure', async () => {
		const f = fakeIssues();
		await syncBlockedIssue(f.gh, promoteFailure('aaa'), true);
		expect(f.issues[0]!.title).toMatch(/promotion/i);
		expect(f.issues[0]!.title).not.toMatch(/boot check/);
	});

	it('retitles an open boot-failure issue when the next failure is a promotion', async () => {
		const f = fakeIssues();
		await syncBlockedIssue(f.gh, failure('aaa'), true);
		expect(f.issues[0]!.title).toMatch(/boot check/);
		expect(await syncBlockedIssue(f.gh, promoteFailure('bbb'), true)).toBe('updated');
		expect(f.issues).toHaveLength(1);
		expect(f.issues[0]!.title).not.toMatch(/boot check/);
	});

	it('a later promoted build closes it, saying it is live', async () => {
		const f = fakeIssues();
		await syncBlockedIssue(f.gh, promoteFailure('aaa'), true);
		expect(await syncBlockedIssue(f.gh, { ok: true, sha: 'ccc' }, true)).toBe('closed');
		expect(f.comments[0]!.body).toContain('ccc');
		expect(f.comments[0]!.body).toContain('live on robocross.vercel.app');
	});
});
