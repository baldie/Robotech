import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	closingIssues,
	containsKey,
	gather,
	inWindow,
	mapLimit,
	parseCutoff,
	reader,
	releaseJob,
	releaseOutcome,
	releasedSha,
	shipments,
	snapshot,
	type Http,
	type Inputs,
	type MergedPr
} from './flow-metrics.ts';
import { percentile } from './flow-stages.ts';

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

	it('names the commit the gate checked, which may be older than main (#3066)', () => {
		const sha = 'a'.repeat(40);
		expect(releasedSha(`2026-12-25T13:00:00Z ${sha}: check\nafter check: promote`)).toBe(sha);
		expect(releasedSha('after check: promote')).toBeNull();
	});

	it('a cancelled release job (cancel-in-progress) is no release, like a skipped one (#1914)', () => {
		expect(releaseJob('cancelled')).toBe('none');
		expect(releaseJob('skipped')).toBe('none');
		expect(releaseJob('failure')).toBe('failed');
		expect(releaseJob('timed_out')).toBe('failed');
		expect(releaseJob('success')).toBe('log');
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

	it('a decision card a PR body closes is never a shipment (#1914)', () => {
		const w = world({
			merged: [pr(1, CUT - 3 * H, [10, 20])],
			releases: [{ sha: 'L1', at: CUT - 2 * H, ok: true }],
			issues: [
				{ number: 10, createdAt: null, claimAt: null, firstClosedAt: CUT - 3 * H },
				{ number: 20, createdAt: null, claimAt: null, firstClosedAt: CUT - 3 * H, decision: true }
			]
		});
		expect(shipments(w).shipped.map((s) => s.issue)).toEqual([10]);
	});

	it('with no verified release in the 48 h scan, older unverified merges show as a gap (#1914)', () => {
		const stalled = world({ merged: [pr(1, CUT - 3 * H, [10])] });
		expect(snapshot(stalled).coverage).toEqual({
			partial: true,
			gaps: ['no verified release in the 48 h scan: older unverified merges unseen']
		});
		const live = world({
			merged: [pr(1, CUT - 3 * H, [10])],
			releases: [{ sha: 'L1', at: CUT - 40 * H, ok: true }]
		});
		expect(snapshot(live).coverage.partial).toBe(false);
	});

	it('marks the now block live when it was read after a past cutoff (#1914)', () => {
		expect(snapshot(world({ nowReadAt: CUT + 30_000 })).now.live).toBe(false);
		expect(snapshot(world({ nowReadAt: CUT + 3 * H })).now.live).toBe(true);
		expect(snapshot(world()).now.live).toBe(false);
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
		const released = { releases: [{ sha: 'L1', at: CUT - 1 * H, ok: true }] };
		expect(snapshot(world({ ...released, gaps: [gap] })).coverage).toEqual({
			partial: true,
			gaps: [gap]
		});
		expect(snapshot(world(released)).coverage.partial).toBe(false);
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

	it('a fetch rejection (ECONNRESET, DNS) backs off and retries instead of killing the run (#1914)', async () => {
		let calls = 0;
		const http: Http = async () => {
			calls++;
			if (calls === 1) throw new Error('read ECONNRESET');
			return res(200, '[2]');
		};
		const waits: number[] = [];
		const gaps: string[] = [];
		const { get } = reader(http, gaps, async (ms) => waits.push(ms));
		expect(await get<number[]>('/x')).toEqual([2]);
		expect(waits).toEqual([5000]);
		const down = reader(
			async () => {
				throw new Error('getaddrinfo ENOTFOUND api.github.com');
			},
			gaps,
			async () => undefined
		);
		expect(await down.get('/y')).toBeNull();
		expect(gaps).toEqual(['failed /y']);
	});

	it('waits for the rate-limit reset only when none remain, else backs off from a minute (#1914)', async () => {
		const now = 1_000_000_000_000;
		const reset = String(now / 1000 + 120);
		const run = async (headers: Record<string, string>) => {
			const answers = [
				res(403, 'You have exceeded a secondary rate limit', headers),
				res(200, '1')
			];
			const waits: number[] = [];
			const { get } = reader(
				async () => answers.shift()!,
				[],
				async (ms) => waits.push(ms),
				() => now
			);
			expect(await get('/x')).toBe(1);
			return waits;
		};
		expect(await run({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': reset })).toEqual([
			120_000
		]);
		expect(await run({ 'x-ratelimit-remaining': '4000', 'x-ratelimit-reset': reset })).toEqual([
			60_000
		]);
	});

	it('sends nothing more once the hourly limit is spent and far from its reset (#3860)', async () => {
		let sent = 0;
		const gaps: string[] = [];
		const { get } = reader(
			async () => {
				sent++;
				return res(403, 'API rate limit exceeded', {
					'x-ratelimit-remaining': '0',
					'x-ratelimit-reset': '3600'
				});
			},
			gaps,
			async () => undefined,
			() => 0
		);
		expect(await get('/x')).toBeNull();
		expect(await get('/y')).toBeNull();
		expect(sent).toBe(1);
		expect(gaps).toEqual(['failed /x', 'failed /y']);
	});

	it('re-reads page 1 after paging, so a row updated mid-scan is not lost (#1914)', async () => {
		// Row 150 sits on page 2 at first, then is updated and jumps to page 1 before page 2 is read.
		let first = true;
		const page1a = Array.from({ length: 100 }, (_, i) => i);
		const page1b = [150, ...page1a.slice(0, 99)];
		const page2 = Array.from({ length: 50 }, (_, i) => 99 + i).filter((n) => n !== 150);
		const http: Http = async (path) => {
			if (path.endsWith('page=1')) {
				const rows = first ? page1a : page1b;
				first = false;
				return res(200, JSON.stringify(rows));
			}
			return res(200, JSON.stringify(page2));
		};
		const { pages } = reader(http, [], async () => undefined);
		const rows = await pages<number>('/pulls', () => false, 5, { reread: true });
		expect(rows).toContain(150);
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

describe('mapLimit', () => {
	it('keeps input order and never runs more than the limit at once', async () => {
		let running = 0;
		let most = 0;
		const out = await mapLimit([5, 1, 4, 2, 3], 2, async (n) => {
			most = Math.max(most, ++running);
			for (let i = 0; i < n; i++) await Promise.resolve();
			running--;
			return n * 10;
		});
		expect(out).toEqual([50, 10, 40, 20, 30]);
		expect(most).toBe(2);
	});

	it('handles no items', async () => {
		expect(await mapLimit([], 8, async (n) => n)).toEqual([]);
	});
});

describe('gather', () => {
	// Its own kept file: the default one would carry answers from the last run of the tests.
	let dir: string;
	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), 'flow-'));
	});
	afterEach(() => rmSync(dir, { recursive: true, force: true }));

	const at = (h: number): string => new Date(CUT - h * H).toISOString();
	/** GitHub with one merged PR closing #7 and #8, and three release-gate runs. */
	const github = (listed: number[]) => {
		const asked: string[] = [];
		const http: Http = async (path) => {
			asked.push(path);
			const answer = (): unknown => {
				if (path.startsWith('/pulls?state=closed'))
					return [
						{
							number: 9,
							head: { ref: 'issue-7' },
							body: 'Closes #7, closes #8',
							merged_at: at(3),
							updated_at: at(3),
							merge_commit_sha: 'a'
						}
					];
				if (path.startsWith('/actions/workflows/release.yml/runs')) {
					const run = { head_sha: 'a', status: 'completed', created_at: at(2) };
					return {
						workflow_runs: [
							{ ...run, id: 1, conclusion: 'skipped' },
							{ ...run, id: 2, conclusion: 'failure' },
							{ ...run, id: 3, conclusion: 'skipped' }
						]
					};
				}
				if (path === '/actions/runs/2/jobs')
					return {
						jobs: [{ id: 5, name: 'release', conclusion: 'failure', completed_at: at(1) }]
					};
				if (/^\/actions\/runs\/\d+\/jobs$/.test(path))
					return { jobs: [{ id: 6, name: 'release', conclusion: 'skipped', completed_at: at(1) }] };
				if (path.startsWith('/issues?state=all'))
					return listed.map((number) => ({ number, created_at: at(number), labels: [] }));
				const one = /^\/issues\/(\d+)$/.exec(path);
				if (one) return { number: Number(one[1]), created_at: at(Number(one[1])), labels: [] };
				return [];
			};
			return { status: 200, headers: new Headers(), text: JSON.stringify(answer()) };
		};
		return { http, asked };
	};

	it('reads no jobs of a release run GitHub skipped (#2856)', async () => {
		const { http, asked } = github([7, 8]);
		const inputs = await gather(http, CUT, () => CUT, join(dir, 'kept.json'));
		expect(asked.filter((p) => p.startsWith('/actions/runs/'))).toEqual(['/actions/runs/2/jobs']);
		expect(inputs.releases).toEqual([{ sha: 'a', at: CUT - H, ok: false }]);
		const again = github([7, 8]);
		const second = await gather(again.http, CUT, () => CUT, join(dir, 'kept.json'));
		expect(again.asked.filter((p) => p.startsWith('/actions/runs/'))).toEqual([]);
		expect(second.releases).toEqual(inputs.releases);
	});

	it('takes ticket facts from the issue list, and reads one the list lacks (#2856)', async () => {
		const { http, asked } = github([7]);
		const inputs = await gather(http, CUT, () => CUT, join(dir, 'kept.json'));
		expect(asked.filter((p) => /^\/issues\/\d+$/.test(p))).toEqual(['/issues/8']);
		expect(inputs.issues.map((i) => [i.number, i.createdAt])).toEqual([
			[7, CUT - 7 * H],
			[8, CUT - 8 * H]
		]);
		expect(inputs.gaps).toEqual([]);
	});

	it('replays inputs saved before the step times, and says they are missing (#3860)', () => {
		const s = snapshot(world());
		expect(s.steps).toBeNull();
		expect(s.notMeasured).toContain('step times (older saved inputs)');
		const flow = { runsFrom: CUT - 27 * H, runs: [], tickets: [], blockers: {}, prs: [] };
		const now = snapshot(world({ flow }));
		expect(now.steps?.now.machineWait).toEqual({ n: 0, oldest: null, unknown: 0 });
		expect(now.notMeasured).not.toContain('step times (older saved inputs)');
		expect(now.notMeasured).not.toContain('stage WIP and waits');
	});
});
