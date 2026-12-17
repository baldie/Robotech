import { describe, expect, it } from 'vitest';
import {
	closingIssues,
	liveAt,
	percentile,
	reviewVerdict,
	shipments,
	snapshot,
	type Inputs,
	type LiveBuild,
	type PrRow
} from './flow-metrics.ts';

const H = 3_600_000;
const NOW = Date.parse('2026-12-17T12:00:00Z');
const iso = (t: number): string => new Date(t).toISOString();

const pr = (n: number, ref: string, mergedAt: number | null, body: string | null): PrRow => ({
	number: n,
	head: { ref, sha: `sha${n}` },
	body,
	merged_at: mergedAt === null ? null : iso(mergedAt),
	closed_at: iso(mergedAt ?? NOW - H),
	created_at: iso(NOW - 30 * H),
	updated_at: iso(NOW - H),
	merge_commit_sha: null
});
const build = (committedAt: number, at: number, state = 'success'): LiveBuild => ({
	sha: `b${at}`,
	committedAt,
	at,
	state
});

describe('closingIssues', () => {
	it('reads every closing keyword once', () => {
		expect(closingIssues('Closes #12.\nFixes #3, and resolves: #12')).toEqual([12, 3]);
	});
	it('ignores plain mentions and empty bodies', () => {
		expect(closingIssues('See #5, refs #6')).toEqual([]);
		expect(closingIssues(null)).toEqual([]);
	});
});

describe('liveAt', () => {
	it('is the first successful build of a commit at or after the merge', () => {
		const builds = [
			build(NOW - 5 * H, NOW - 5 * H),
			build(NOW - 3 * H, NOW - 2 * H, 'failure'),
			build(NOW - 3 * H, NOW - 1 * H),
			build(NOW - 2 * H, NOW - 1.5 * H)
		];
		expect(liveAt(NOW - 4 * H, builds)).toBe(NOW - 1.5 * H);
		expect(liveAt(NOW, builds)).toBeNull();
	});
});

describe('percentile', () => {
	it('takes the nearest rank', () => {
		expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3);
		expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 90)).toBe(9);
		expect(percentile([], 50)).toBeNull();
	});
});

describe('reviewVerdict', () => {
	it('reads the review gate comment', () => {
		expect(reviewVerdict('Review of 49a1e68: **Changes requested**. The diagnosis…')).toBe(
			'changes'
		);
		expect(reviewVerdict('Review of 6d71289c (rv-1889): **Pass**.')).toBe('pass');
		expect(reviewVerdict('I think **Pass** is fine')).toBeNull();
	});
});

describe('shipments', () => {
	it('counts each issue once, at its first live release, and skips batches', () => {
		const prs = [
			pr(1, 'issue-10', NOW - 4 * H, 'Closes #10'),
			pr(2, 'issue-10b', NOW - 3 * H, 'Closes #10'),
			pr(3, 'batch/abc-1-2', NOW - 3 * H, 'Closes #10'),
			pr(4, 'issue-11', NOW - 0.5 * H, 'Closes #11'),
			pr(5, 'chore', NOW - 4 * H, 'no issue')
		];
		const builds = [build(NOW - 3.9 * H, NOW - 3.5 * H), build(NOW - 2.9 * H, NOW - 2.5 * H)];
		const r = shipments(prs, builds, new Map([[10, NOW - 6 * H]]));
		expect(r.shipped).toEqual([{ issue: 10, pr: 1, live: NOW - 3.5 * H, claim: NOW - 6 * H }]);
		expect(r.notLive).toEqual([4]);
		expect(r.noIssue).toEqual([5]);
	});
});

describe('snapshot', () => {
	it('splits counts into the 6 h and 24 h windows', () => {
		const inp: Inputs = {
			now: NOW,
			closedPrs: [
				pr(1, 'issue-10', NOW - 10 * H, 'Closes #10'),
				pr(2, 'issue-11', NOW - 2 * H, 'Closes #11'),
				pr(3, 'batch/x-2', null, null)
			],
			builds: [build(NOW - 9 * H, NOW - 9 * H), build(NOW - 1.5 * H, NOW - 1 * H)],
			claims: new Map([
				[10, NOW - 12 * H],
				[11, null]
			]),
			closedIssues: [
				{ closed_at: iso(NOW - 1 * H), state_reason: 'completed' },
				{ closed_at: iso(NOW - 20 * H), state_reason: 'completed' },
				{ closed_at: iso(NOW - 1 * H), state_reason: 'not_planned' }
			],
			comments: [
				{ body: 'Review of abcdef1: **Pass**', created_at: iso(NOW - 1 * H) },
				{ body: 'Review of abcdef2: **Changes requested**', created_at: iso(NOW - 8 * H) }
			],
			open: {
				prs: [
					{ ref: 'issue-12', createdAt: NOW - 5 * H, ready: true },
					{ ref: 'issue-13', createdAt: NOW - 1 * H, ready: false },
					{ ref: 'batch/y-12', createdAt: NOW - 0.2 * H, ready: true }
				],
				inProgress: 4,
				held: 1,
				stuck: 0
			}
		};
		const s = snapshot(inp);
		expect(s.id).toBe('2026-12-17T12Z');
		expect(s.windows.h6).toMatchObject({ shipped: 1, merges: 1, builds: 1, closed: 1, batches: 1 });
		expect(s.windows.h6.cycleHours).toEqual({ p50: null, p90: null, n: 0, unknown: 1 });
		expect(s.windows.h24).toMatchObject({ shipped: 2, merges: 2, builds: 2, closed: 2 });
		expect(s.windows.h24.cycleHours).toEqual({ p50: 3, p90: 3, n: 1, unknown: 1 });
		expect(s.windows.h24.reviews).toEqual({ pass: 1, changes: 1, reworkRate: 0.5 });
		expect(s.now).toMatchObject({
			openPrs: 2,
			mergeReady: 1,
			openBatches: 1,
			oldestMergeReadyHours: 5,
			mergedNotLive: 0,
			lastMergeHoursAgo: 2,
			inProgress: 4
		});
	});
});
