import { describe, expect, it } from 'vitest';
import {
	REVIEW_COMMENTERS,
	parseReviewComment,
	planReviewRecord,
	runReviewRecordPass,
	type ReviewComment,
	type ReviewRecordDeps
} from './review-record.ts';
import type { ReviewStatus } from './review-gate.ts';

const HEAD = '6ff73e2a1b2c3d4e5f60718293a4b5c6d7e8f901';
const OLD = '92a4a73ffffffffffffffffffffffffffffffff0';
const MARK = '<!-- follow-up-done: tower-cloud run=rv-1702 -->';
const FOOT = '— posted by a Tower cloud builder (shows as baldie: #1064)';

const body = (sha: string, verdict: string, marker = MARK) =>
	`Review of ${sha.slice(0, 7)}: **${verdict}**. Why, in one sentence.\n\nFindings.\n\n${marker}\n${FOOT}`;

const comment = (over: Partial<ReviewComment> = {}): ReviewComment => ({
	id: 10,
	author: 'baldie',
	body: body(HEAD, 'Pass'),
	createdAt: '2026-12-16T12:00:00Z',
	url: 'https://github.com/baldie/Robotech/pull/1702#issuecomment-10',
	...over
});

const status = (over: Partial<ReviewStatus> = {}): ReviewStatus => ({
	id: 1,
	sha: HEAD,
	context: 'review',
	state: 'success',
	creator: 'robotech-runner[bot]',
	createdAt: '2026-12-16T12:05:00Z',
	...over
});

describe('parseReviewComment', () => {
	it('reads Pass and Changes requested with the sha', () => {
		expect(parseReviewComment(body(HEAD, 'Pass'))).toEqual({ sha7: '6ff73e2', verdict: 'pass' });
		expect(parseReviewComment(body(HEAD, 'Changes requested'))).toEqual({
			sha7: '6ff73e2',
			verdict: 'changes'
		});
	});

	it('needs the follow-up-done marker', () => {
		expect(parseReviewComment(body(HEAD, 'Pass', ''))).toBeNull();
	});

	it('needs the verdict on the first line', () => {
		expect(parseReviewComment(`Some lead-in.\n${body(HEAD, 'Pass')}`)).toBeNull();
		expect(parseReviewComment(body(HEAD, 'Looks fine'))).toBeNull();
	});

	it('takes a longer sha but not a shorter one', () => {
		const long = `Review of ${HEAD}: **Pass**.\n${MARK}`;
		expect(parseReviewComment(long)?.sha7).toBe(HEAD);
		expect(parseReviewComment(`Review of 6ff73e: **Pass**.\n${MARK}`)).toBeNull();
	});

	it('ignores a marker quoted in code', () => {
		const quoted = `Review of 6ff73e2: **Pass**.\n\`${MARK}\``;
		expect(parseReviewComment(quoted)).toBeNull();
		const fenced = `Review of 6ff73e2: **Pass**.\n\`\`\`\n${MARK}\n\`\`\``;
		expect(parseReviewComment(fenced)).toBeNull();
	});
});

describe('planReviewRecord', () => {
	it('pass sets success on the head, linking the comment', () => {
		expect(planReviewRecord([comment()], [], HEAD)).toEqual({
			kind: 'set',
			sha: HEAD,
			state: 'success',
			description: 'Review: pass',
			targetUrl: comment().url,
			commentId: 10
		});
	});

	it('changes requested sets failure', () => {
		const plan = planReviewRecord([comment({ body: body(HEAD, 'Changes requested') })], [], HEAD);
		expect(plan).toMatchObject({
			kind: 'set',
			state: 'failure',
			description: 'Review: changes requested'
		});
	});

	it('a stale sha does nothing', () => {
		const plan = planReviewRecord([comment({ body: body(OLD, 'Pass') })], [], HEAD);
		expect(plan).toMatchObject({ kind: 'none' });
	});

	it('an untrusted author does nothing', () => {
		for (const author of ['mallory', 'Baldie-fan', 'robotech-runner', 'github-actions[bot]', '']) {
			expect(planReviewRecord([comment({ author })], [], HEAD)).toMatchObject({ kind: 'none' });
		}
		expect(REVIEW_COMMENTERS).toEqual(['baldie', 'robotech-runner[bot]']);
	});

	it('the app counts as a reviewer', () => {
		const plan = planReviewRecord([comment({ author: 'robotech-runner[bot]' })], [], HEAD);
		expect(plan).toMatchObject({ kind: 'set', state: 'success' });
	});

	it('an untrusted newer comment does not hide the trusted one', () => {
		const fake = comment({
			id: 20,
			author: 'mallory',
			body: body(HEAD, 'Changes requested'),
			createdAt: '2026-12-16T13:00:00Z'
		});
		expect(planReviewRecord([comment(), fake], [], HEAD)).toMatchObject({ state: 'success' });
	});

	it('the newest trusted review comment wins', () => {
		const pass = comment();
		const changes = comment({
			id: 11,
			body: body(HEAD, 'Changes requested'),
			createdAt: '2026-12-16T12:30:00Z',
			url: 'u11'
		});
		expect(planReviewRecord([changes, pass], [], HEAD)).toMatchObject({
			state: 'failure',
			commentId: 11
		});
	});

	it('a newer review of an older sha hides an older review of the head', () => {
		const stale = comment({ id: 11, body: body(OLD, 'Pass'), createdAt: '2026-12-16T12:30:00Z' });
		expect(planReviewRecord([comment(), stale], [], HEAD)).toMatchObject({ kind: 'none' });
	});

	it('an already-set status is left alone', () => {
		expect(planReviewRecord([comment()], [status()], HEAD)).toMatchObject({ kind: 'none' });
		// A verdict set after the comment (by hand, say) is not overwritten.
		const later = status({ state: 'failure', createdAt: '2026-12-16T12:10:00Z' });
		expect(planReviewRecord([comment()], [later], HEAD)).toMatchObject({ kind: 'none' });
	});

	it('a pending status gives way to the verdict', () => {
		const pending = status({ state: 'pending', createdAt: '2026-12-16T11:00:00Z' });
		expect(planReviewRecord([comment()], [pending], HEAD)).toMatchObject({
			kind: 'set',
			state: 'success'
		});
	});

	it('a newer verdict comment replaces an older, different status', () => {
		const old = status({ state: 'failure', createdAt: '2026-12-16T11:00:00Z' });
		expect(planReviewRecord([comment()], [old], HEAD)).toMatchObject({ state: 'success' });
	});

	it('ignores statuses from anyone else or on another commit', () => {
		const others = [
			status({ creator: 'mallory' }),
			status({ sha: OLD }),
			status({ context: 'ci' })
		];
		expect(planReviewRecord([comment()], others, HEAD)).toMatchObject({ kind: 'set' });
	});

	it('no review comment does nothing', () => {
		expect(planReviewRecord([], [], HEAD)).toMatchObject({ kind: 'none' });
	});
});

describe('runReviewRecordPass', () => {
	function deps(over: Partial<ReviewRecordDeps> = {}) {
		const set: { sha: string; state: string; targetUrl: string }[] = [];
		const logs: string[] = [];
		const d: ReviewRecordDeps = {
			repo: 'baldie/Robotech',
			log: (l) => logs.push(l),
			listOpenPrs: async () => [
				{ number: 1702, draft: false, headSha: HEAD, headRepo: 'baldie/Robotech' },
				{ number: 9, draft: false, headSha: HEAD, headRepo: 'mallory/Robotech' }
			],
			reviewComments: async () => [comment()],
			reviewStatuses: async () => [],
			setReviewStatus: async (s) => {
				set.push({ sha: s.sha, state: s.state, targetUrl: s.targetUrl });
			},
			...over
		};
		return { d, set, logs };
	}

	it('sets the status from the comment, skipping forks', async () => {
		const { d, set } = deps();
		expect(await runReviewRecordPass(d)).toEqual([1702]);
		expect(set).toEqual([{ sha: HEAD, state: 'success', targetUrl: comment().url }]);
	});

	it('a failed write is logged, not thrown', async () => {
		const { d, logs } = deps({
			setReviewStatus: async () => {
				throw new Error('403');
			}
		});
		expect(await runReviewRecordPass(d)).toEqual([]);
		expect(logs.join('\n')).toMatch(/#1702: could not set review/);
	});

	it('does not read statuses when no comment applies', async () => {
		let read = 0;
		const { d, set } = deps({
			reviewComments: async () => [],
			reviewStatuses: async () => {
				read++;
				return [];
			}
		});
		await runReviewRecordPass(d);
		expect(read).toBe(0);
		expect(set).toEqual([]);
	});
});
