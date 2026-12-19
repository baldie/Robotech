import { describe, expect, it } from 'vitest';
import {
	REVIEW_LEASE_MS,
	builtByLines,
	isAgentRef,
	latestReview,
	needsReview,
	reviewAllows,
	reviewRunning,
	reviewState,
	type ReviewStatus
} from './review-gate.ts';

const status = (over: Partial<ReviewStatus> = {}): ReviewStatus => ({
	id: 1,
	sha: 'head',
	context: 'review',
	state: 'success',
	creator: 'baldie',
	...over
});

describe('builtByLines', () => {
	it('reads the model and tier, bold or plain', () => {
		expect(builtByLines('x\nBuilt by: Claude Sonnet 5.5 (Sonnet tier)\ny')).toEqual([
			{ model: 'Claude Sonnet 5.5', tier: 'Sonnet' }
		]);
		expect(builtByLines('**Built by:** Claude Haiku 5.5 (Haiku tier)')).toEqual([
			{ model: 'Claude Haiku 5.5', tier: 'Haiku' }
		]);
		expect(builtByLines('Built by: Claude Opus 5.5')).toEqual([
			{ model: 'Claude Opus 5.5', tier: null }
		]);
	});

	it('ignores a line quoted in code', () => {
		const body =
			'Each PR states `Built by: <model>`.\n```\nBuilt by: Claude Haiku 5.5 (Haiku tier)\n```';
		expect(builtByLines(body)).toEqual([]);
	});
});

describe('needsReview (#1424)', () => {
	const opus = 'Built by: Claude Opus 5.5 (Opus tier)';
	it('Opus outside src/core: no review', () => {
		expect(needsReview({ body: opus, headRef: 'issue-1', paths: ['tools/a.ts'] })).toEqual({
			needed: false,
			why: []
		});
	});

	it('any other tier needs review', () => {
		const got = needsReview({
			body: 'Built by: Claude Sonnet 5.5 (Sonnet tier)',
			headRef: 'issue-1',
			paths: ['src/ui/a.ts']
		});
		expect(got).toEqual({ needed: true, why: ['built by Sonnet tier'] });
	});

	it('any PR touching src/core needs review, from any model or branch', () => {
		expect(needsReview({ body: opus, headRef: 'issue-1', paths: ['src/core/run.ts'] })).toEqual({
			needed: true,
			why: ['touches src/core']
		});
		expect(needsReview({ body: '', headRef: 'fix-thing', paths: ['src/core/x.ts'] }).needed).toBe(
			true
		);
	});

	it('an agent PR with no Built by line needs review; a non-agent branch does not', () => {
		for (const headRef of [
			'claude/x',
			'keel/daily-audit-2026-12-19',
			'codex/traversal-2112',
			'lark/ideas-2026-12-19',
			'mach/sweep-fix'
		]) {
			expect(isAgentRef(headRef)).toBe(true);
			expect(needsReview({ body: 'Closes #3', headRef, paths: [] }).why).toEqual([
				'no Built by line'
			]);
		}
		expect(isAgentRef('my-branch')).toBe(false);
		expect(needsReview({ body: 'Closes #3', headRef: 'my-branch', paths: [] }).needed).toBe(false);
	});

	it('one non-Opus line among several is enough', () => {
		const body = `${opus}\nBuilt by: Claude Haiku 5.5 (Haiku tier)`;
		expect(needsReview({ body, headRef: 'issue-1', paths: [] }).why).toEqual([
			'built by Haiku tier'
		]);
	});
});

describe('the review record', () => {
	it('passed on the head commit', () => {
		expect(reviewState([status()], 'head')).toBe('passed');
	});

	it('a pass on an older head is not enough', () => {
		expect(reviewState([status({ sha: 'older' })], 'head')).toBe('none');
	});

	it('changes requested: failure or error, the latest status winning', () => {
		expect(reviewState([status({ id: 1 }), status({ id: 2, state: 'failure' })], 'head')).toBe(
			'changes'
		);
		expect(reviewState([status({ id: 3, state: 'error' })], 'head')).toBe('changes');
		expect(reviewState([status({ id: 2, state: 'failure' }), status({ id: 3 })], 'head')).toBe(
			'passed'
		);
	});

	it('ignores other contexts and untrusted setters', () => {
		expect(reviewState([status({ context: 'ci' })], 'head')).toBe('none');
		expect(reviewState([status({ creator: 'stranger' })], 'head')).toBe('none');
		expect(reviewState([status({ creator: null })], 'head')).toBe('none');
		expect(
			latestReview(
				[
					status({ id: 9, creator: 'stranger', state: 'success' }),
					status({ id: 2, state: 'failure' })
				],
				'head'
			)?.id
		).toBe(2);
		expect(reviewState([status({ creator: 'robotech-runner[bot]' })], 'head')).toBe('passed');
	});

	it('a pending review is running until its lease runs out', () => {
		const at = '2026-12-14T12:00:00Z';
		const s = [status({ state: 'pending', createdAt: at })];
		expect(reviewState(s, 'head')).toBe('pending');
		expect(reviewRunning(s, 'head', new Date(Date.parse(at) + 60_000))).toBe(true);
		expect(reviewRunning(s, 'head', new Date(Date.parse(at) + REVIEW_LEASE_MS))).toBe(false);
	});

	it('reviewAllows passes only a passed review, and fails closed on null', () => {
		const g = (state: 'passed' | 'changes' | 'pending' | 'none' | null) => ({
			needed: true,
			why: ['touches src/core'],
			state
		});
		expect(reviewAllows(g('passed')).ok).toBe(true);
		for (const s of ['changes', 'pending', 'none', null] as const) {
			expect(reviewAllows(g(s)).ok).toBe(false);
		}
		expect(reviewAllows({ needed: false, why: [], state: null }).ok).toBe(true);
	});
});
