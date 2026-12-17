import { describe, expect, it } from 'vitest';
import {
	closingIssues,
	containsKey,
	inWindow,
	parseCutoff,
	percentile,
	reader,
	releaseOutcome,
	shipments,
	snapshot,
	type Http,
	type Inputs,
	type MergedPr
} from './flow-metrics.ts';

const H = 3_600_000;
const CUT = Date.parse('2026-12-17T12:00:00Z');

const pr = (n: number, mergedAt: number, issues: number[], sha = `m${n}`): MergedPr => ({
	number: n,
	mergedAt,
	mergeSha: sha,
	issues
});

/** Inputs where every live release contains every earlier merge, unless `contains` is given. */
function world(over: Partial<Inputs> = {}): Inputs {
	const w: Inputs = {
		schema: 1,
		cutoff: CUT,
		merged: [],
		releases: [],
		contains: {},
		issues: [],
		builds: [],
		reviews: [],
		open: {
			prs: [],
			labels: {
				'in-progress': { issues: 0, prs: 0 },
				held: { issues: 0, prs: 0 },
				stuck: { issues: 0, prs: 0 }
			}
		},
		gaps: [],
		...over
	};
	if (!over.contains) {
		for (const p of w.merged)
			for (const r of w.releases)
				if (r.at >= p.mergedAt) w.contains[containsKey(p.mergeSha, r.sha)] = true;
	}
	return w;
}

describe('closingIssues', () => {
	it('reads every closing keyword once and ignores mentions', () => {
		expect(closingIssues('Closes #12.\nFixes #3, and resolves: #12')).toEqual([12, 3]);
		expect(closingIssues('See #5, refs #6')).toEqual([]);
		expect(closingIssues(null)).toEqual([]);
	});
});

describe('windows', () => {
	it('are half-open: [cutoff - d, cutoff)', () => {
		expect(inWindow(CUT, CUT, 'h6')).toBe(false);
		expect(inWindow(CUT - 6 * H, CUT, 'h6')).toBe(true);
		expect(inWindow(CUT - 6 * H - 1, CUT, 'h6')).toBe(false);
		expect(inWindow(CUT - 1, CUT, 'h6')).toBe(true);
	});

	it('take a fixed --cutoff, else now to the minute', () => {
		expect(parseCutoff(['--cutoff', '2026-12-17T08:00Z'], 0)).toBe(Date.parse('2026-12-17T08:00Z'));
		expect(parseCutoff([], CUT + 59_999)).toBe(CUT);
		expect(() => parseCutoff(['--cutoff', 'soon'], 0)).toThrow(/ISO/);
	});
});

describe('percentile', () => {
	it('takes the nearest rank', () => {
		expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3);
		expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 90)).toBe(9);
		expect(percentile([], 50)).toBeNull();
	});
});

describe('releaseOutcome', () => {
	it('reads only a promotion or a confirmed production as live', () => {
		expect(releaseOutcome('after check: promote\npromoted dpl_5zt to production')).toBe('promoted');
		expect(releaseOutcome('dpl_1 is already production; nothing to promote')).toBe(
			'already-production'
		);
		expect(releaseOutcome('after check: skip:superseded')).toBeNull();
	});
});

describe('shipments (playbook §2 smoke cases)', () => {
	it('a morning release containing several issues counts each once', () => {
		const w = world({
			merged: [pr(1, CUT - 10 * H, [10]), pr(2, CUT - 9 * H, [11, 12]), pr(3, CUT - 8 * H, [10])],
			releases: [{ sha: 'L1', at: CUT - 4 * H, ok: true }],
			issues: [10, 11, 12].map((n) => ({
				number: n,
				createdAt: CUT - 20 * H,
				claimAt: CUT - 12 * H,
				firstClosedAt: CUT - 8 * H
			}))
		});
		const s = snapshot(w);
		expect(s.windows.h6.shipped).toBe(3);
		expect(s.windows.h24.merges).toBe(3);
		expect(s.windows.h24.claimToLiveHours).toEqual({ p50: 8, p90: 8, n: 3, unknown: 0 });
		expect(s.windows.h24.creationToLiveHours).toEqual({ p50: 16, n: 3 });
	});

	it('a superseded build (no promotion) is never live; the merge awaits verification', () => {
		const w = world({
			merged: [pr(1, CUT - 3 * H, [10])],
			builds: [{ sha: 'm1', at: CUT - 2.9 * H, state: 'success' }]
		});
		const s = snapshot(w);
		expect(s.windows.h6).toMatchObject({ shipped: 0, merges: 1, mergedUnverified: 1, builds: 1 });
		expect(s.now.oldestUnverifiedMergeHours).toBe(3);
	});

	it('a release that does not contain the merge does not ship it', () => {
		const w = world({
			merged: [pr(1, CUT - 3 * H, [10])],
			releases: [
				{ sha: 'L1', at: CUT - 2 * H, ok: true },
				{ sha: 'L2', at: CUT - 1 * H, ok: true }
			],
			contains: { [containsKey('m1', 'L1')]: false, [containsKey('m1', 'L2')]: true }
		});
		expect(shipments(w).shipped).toEqual([
			{ issue: 10, pr: 1, live: CUT - 1 * H, claimAt: null, createdAt: null }
		]);
	});

	it('a renewed claim keeps the first claim time', () => {
		// gather() takes the earliest `in-progress` label event; a renewal adds none.
		const w = world({
			merged: [pr(1, CUT - 3 * H, [10])],
			releases: [{ sha: 'L1', at: CUT - 2 * H, ok: true }],
			issues: [{ number: 10, createdAt: null, claimAt: CUT - 7 * H, firstClosedAt: CUT - 3 * H }]
		});
		expect(snapshot(w).windows.h6.claimToLiveHours).toEqual({ p50: 5, p90: 5, n: 1, unknown: 0 });
	});

	it('an issue closed before this scan is a repeat, never a second shipment', () => {
		const w = world({
			merged: [pr(1, CUT - 3 * H, [10])],
			releases: [{ sha: 'L1', at: CUT - 2 * H, ok: true }],
			issues: [{ number: 10, createdAt: null, claimAt: null, firstClosedAt: CUT - 100 * H }]
		});
		const s = snapshot(w);
		expect(s.windows.h6.shipped).toBe(0);
		expect(s.windows.h6.repeatClosures).toBe(1);
	});

	it('a failed release counts as failed, not live', () => {
		const w = world({
			merged: [pr(1, CUT - 3 * H, [10])],
			releases: [{ sha: 'L1', at: CUT - 2 * H, ok: false }]
		});
		expect(snapshot(w).windows.h6).toMatchObject({
			shipped: 0,
			failedReleases: 1,
			mergedUnverified: 1
		});
	});

	it('nothing at or after the cutoff counts', () => {
		const w = world({
			merged: [pr(1, CUT - 1 * H, [10]), pr(2, CUT, [11])],
			releases: [{ sha: 'L1', at: CUT, ok: true }]
		});
		expect(snapshot(w).windows.h6).toMatchObject({ shipped: 0, merges: 1 });
	});

	it('replaying the same inputs and cutoff gives the same snapshot', () => {
		const w = world({
			merged: [pr(2, CUT - 9 * H, [11, 12]), pr(1, CUT - 10 * H, [10])],
			releases: [
				{ sha: 'L2', at: CUT - 1 * H, ok: true },
				{ sha: 'L1', at: CUT - 4 * H, ok: true }
			],
			reviews: [{ at: CUT - 2 * H, verdict: 'pass' }]
		});
		const again = JSON.parse(JSON.stringify(w)) as Inputs;
		again.merged.reverse();
		again.releases.reverse();
		expect(JSON.stringify(snapshot(again))).toBe(JSON.stringify(snapshot(w)));
	});

	it('an API gap marks the snapshot partial', () => {
		const gap = 'failed /pulls?state=open&per_page=100&page=1';
		expect(snapshot(world({ gaps: [gap] })).coverage).toEqual({ partial: true, gaps: [gap] });
		expect(snapshot(world()).coverage.partial).toBe(false);
	});

	it('reports open state and rework at the cutoff', () => {
		const w = world({
			merged: [pr(1, CUT - 2 * H, [])],
			reviews: [
				{ at: CUT - 1 * H, verdict: 'pass' },
				{ at: CUT - 8 * H, verdict: 'changes' }
			],
			open: {
				prs: [
					{ number: 5, createdAt: CUT - 5 * H, ready: true },
					{ number: 6, createdAt: CUT - 1 * H, ready: false },
					{ number: 7, createdAt: CUT - 1 * H, ready: null }
				],
				labels: {
					'in-progress': { issues: 4, prs: 0 },
					held: { issues: 1, prs: 0 },
					stuck: { issues: 0, prs: 2 }
				}
			}
		});
		const s = snapshot(w);
		expect(s.windows.h24.reviews).toEqual({ pass: 1, changes: 1, reworkRate: 0.5 });
		expect(s.now).toMatchObject({
			openPrs: 3,
			cleanGreen: 1,
			mergeabilityUnknown: 1,
			oldestCleanGreenHours: 5,
			lastMergeHoursAgo: 2
		});
		expect(s.now.labelled.stuck).toEqual({ issues: 0, prs: 2 });
	});
});

describe('reader', () => {
	const res = (status: number, text: string, headers: Record<string, string> = {}) => ({
		status,
		text,
		headers: new Headers(headers)
	});

	it('waits out a secondary rate limit, then reads', async () => {
		const answers = [
			res(403, 'You have exceeded a secondary rate limit', { 'retry-after': '7' }),
			res(200, '[1]')
		];
		const http: Http = async () => answers.shift()!;
		const waits: number[] = [];
		const gaps: string[] = [];
		const { get } = reader(http, gaps, async (ms) => waits.push(ms));
		expect(await get<number[]>('/x')).toEqual([1]);
		expect(waits).toEqual([7000]);
		expect(gaps).toEqual([]);
	});

	it('records a 404 or a refused read as a gap instead of failing the run', async () => {
		const gaps: string[] = [];
		const { get } = reader(
			async () => res(404, '{}'),
			gaps,
			async () => undefined
		);
		expect(await get('/issues/99999')).toBeNull();
		const refused = reader(
			async () => res(403, 'Resource not accessible'),
			gaps,
			async () => 0
		);
		expect(await refused.get('/actions/jobs/1/logs')).toBeNull();
		expect(gaps).toEqual(['404 /issues/99999', 'failed /actions/jobs/1/logs']);
	});

	it('records a page cap as a gap', async () => {
		const full = JSON.stringify(Array.from({ length: 100 }, (_, i) => i));
		const gaps: string[] = [];
		const { pages } = reader(
			async () => res(200, full),
			gaps,
			async () => undefined
		);
		expect(await pages<number>('/pulls', () => false, 2)).toHaveLength(200);
		expect(gaps).toEqual(['page cap 2 /pulls']);
	});
});
