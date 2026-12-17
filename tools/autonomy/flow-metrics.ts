// Keel's measurement (Decision 0020, #1883): one JSON snapshot of the
// pipeline's flow, printed on one line for `keel-data/metrics.jsonl`.
//
//   npm run -s flow:metrics            # prints the snapshot
//   npm run -s flow:metrics -- --pretty
//
// What it counts, over rolling 6 h and 24 h windows ending now:
//
//   - shipped: distinct issues that went live. An issue is live at the first
//     Vercel `success` status on a main merge commit at or after the merge of
//     the PR that closes it (`Closes #n` in the body). Each issue counts once,
//     at its first live release. Batch PRs (`batch/…`) are never counted: the
//     sweep merges their members, which carry the issues.
//   - merges: non-batch PRs merged; batches: batch PRs closed (green or red:
//     the sweep closes every batch, merging its members when green).
//   - builds: Vercel production builds, read from the `Vercel` commit status
//     on main's merge commits (success, failure or error; pending skipped).
//   - closed: issues closed as completed, not PRs.
//   - reviews: `Review of <sha>: **Pass**` / `**Changes requested**` comments.
//   - cycle: claim to live, in hours (p50, p90), over issues shipped. The claim
//     is the first time `in-progress` was added to the issue. Missing evidence
//     (no claim event, no closing issue) is counted under `unknown`.
//   - now: open PRs, those `clean` with `ci` and `visual` green (merge-ready
//     before the review and shot gates, which this does not read), open
//     batches, and issues labelled in-progress, held or stuck.
//
// REST only through the Robotech Runner app token (the cloud proxy refuses
// GraphQL). Pure functions are exported for flow-metrics.test.ts.

import { pathToFileURL } from 'node:url';
import { APP, mintInstallationToken } from './app-token.ts';
import { restApi } from './status-cli.ts';
import type { RestApi } from './status.ts';

const HOUR = 3_600_000;
export const WINDOWS = { h6: 6 * HOUR, h24: 24 * HOUR } as const;
type WindowKey = keyof typeof WINDOWS;

export interface PrRow {
	number: number;
	head: { ref: string; sha: string };
	body: string | null;
	merged_at: string | null;
	closed_at: string | null;
	created_at: string;
	updated_at: string;
	merge_commit_sha: string | null;
}

export interface LiveBuild {
	sha: string;
	/** When the commit landed on main (committer date), epoch ms. */
	committedAt: number;
	/** When Vercel reported, epoch ms. */
	at: number;
	state: string;
}

export const isBatch = (ref: string): boolean => ref.startsWith('batch/');

/** Issues a PR body closes (`Closes #12`, `fixes #3, #4` counts only #3). */
export function closingIssues(body: string | null): number[] {
	if (!body) return [];
	const out = new Set<number>();
	for (const m of body.matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+#(\d+)/gi)) {
		out.add(Number(m[1]));
	}
	return [...out];
}

/** The first successful Vercel build that contains a merge at `mergedAt`. */
export function liveAt(mergedAt: number, builds: LiveBuild[]): number | null {
	let best: number | null = null;
	for (const b of builds) {
		if (b.state !== 'success' || b.committedAt < mergedAt) continue;
		if (best === null || b.at < best) best = b.at;
	}
	return best;
}

export function inWindow(t: number | null, now: number, key: WindowKey): boolean {
	return t !== null && t <= now && t > now - WINDOWS[key];
}

/** Nearest-rank percentile; null for no samples. */
export function percentile(values: number[], p: number): number | null {
	if (values.length === 0) return null;
	const s = [...values].sort((a, b) => a - b);
	const i = Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1));
	return s[i] ?? null;
}

const round1 = (h: number | null): number | null => (h === null ? null : Math.round(h * 10) / 10);

export interface Shipment {
	issue: number;
	pr: number;
	live: number;
	claim: number | null;
}

/** Each issue once, at its first live release. */
export function shipments(
	prs: PrRow[],
	builds: LiveBuild[],
	claims: Map<number, number | null>
): { shipped: Shipment[]; noIssue: number[]; notLive: number[] } {
	const first = new Map<number, Shipment>();
	const noIssue: number[] = [];
	const notLive: number[] = [];
	for (const pr of prs) {
		if (!pr.merged_at || isBatch(pr.head.ref)) continue;
		const live = liveAt(Date.parse(pr.merged_at), builds);
		if (live === null) {
			notLive.push(pr.number);
			continue;
		}
		const issues = closingIssues(pr.body);
		if (issues.length === 0) noIssue.push(pr.number);
		for (const issue of issues) {
			const prev = first.get(issue);
			if (!prev || live < prev.live) {
				first.set(issue, { issue, pr: pr.number, live, claim: claims.get(issue) ?? null });
			}
		}
	}
	return { shipped: [...first.values()], noIssue, notLive };
}

export interface ReviewComment {
	body: string;
	created_at: string;
}

export function reviewVerdict(body: string): 'pass' | 'changes' | null {
	const m = /^\s*Review of [0-9a-f]{7,40}\b[^\n]*?\*\*(Pass|Changes requested)\*\*/i.exec(body);
	if (!m) return null;
	return m[1]!.toLowerCase() === 'pass' ? 'pass' : 'changes';
}

export interface Snapshot {
	id: string;
	at: string;
	windows: Record<
		WindowKey,
		{
			shipped: number;
			merges: number;
			batches: number;
			builds: number;
			buildsFailed: number;
			closed: number;
			reviews: { pass: number; changes: number; reworkRate: number | null };
			cycleHours: { p50: number | null; p90: number | null; n: number; unknown: number };
			mergedNoIssue: number;
		}
	>;
	now: {
		openPrs: number;
		mergeReady: number;
		openBatches: number;
		oldestMergeReadyHours: number | null;
		mergedNotLive: number;
		lastMergeHoursAgo: number | null;
		inProgress: number;
		held: number;
		stuck: number;
	};
}

export interface Inputs {
	now: number;
	closedPrs: PrRow[];
	builds: LiveBuild[];
	claims: Map<number, number | null>;
	closedIssues: { closed_at: string | null; state_reason?: string | null }[];
	comments: ReviewComment[];
	open: {
		prs: { ref: string; createdAt: number; ready: boolean }[];
		inProgress: number;
		held: number;
		stuck: number;
	};
}

export function snapshot(inp: Inputs): Snapshot {
	const { now } = inp;
	const ship = shipments(inp.closedPrs, inp.builds, inp.claims);
	const windows = {} as Snapshot['windows'];
	for (const key of Object.keys(WINDOWS) as WindowKey[]) {
		const shipped = ship.shipped.filter((s) => inWindow(s.live, now, key));
		const cycles = shipped.flatMap((s) => (s.claim === null ? [] : [(s.live - s.claim) / HOUR]));
		const merged = inp.closedPrs.filter(
			(p) =>
				!isBatch(p.head.ref) && inWindow(p.merged_at ? Date.parse(p.merged_at) : null, now, key)
		);
		const reviews = inp.comments
			.filter((c) => inWindow(Date.parse(c.created_at), now, key))
			.map((c) => reviewVerdict(c.body));
		const pass = reviews.filter((r) => r === 'pass').length;
		const changes = reviews.filter((r) => r === 'changes').length;
		const builds = inp.builds.filter((b) => inWindow(b.at, now, key));
		windows[key] = {
			shipped: shipped.length,
			merges: merged.length,
			batches: inp.closedPrs.filter(
				(p) =>
					isBatch(p.head.ref) && inWindow(p.closed_at ? Date.parse(p.closed_at) : null, now, key)
			).length,
			builds: builds.length,
			buildsFailed: builds.filter((b) => b.state !== 'success').length,
			closed: inp.closedIssues.filter(
				(i) =>
					(i.state_reason ?? 'completed') === 'completed' &&
					inWindow(i.closed_at ? Date.parse(i.closed_at) : null, now, key)
			).length,
			reviews: {
				pass,
				changes,
				reworkRate:
					pass + changes === 0 ? null : Math.round((changes / (pass + changes)) * 100) / 100
			},
			cycleHours: {
				p50: round1(percentile(cycles, 50)),
				p90: round1(percentile(cycles, 90)),
				n: cycles.length,
				unknown: shipped.length - cycles.length
			},
			mergedNoIssue: merged.filter((p) => closingIssues(p.body).length === 0).length
		};
	}
	const ready = inp.open.prs.filter((p) => p.ready && !isBatch(p.ref));
	const lastMerge = Math.max(
		...inp.closedPrs.flatMap((p) =>
			p.merged_at && !isBatch(p.head.ref) ? [Date.parse(p.merged_at)] : []
		)
	);
	return {
		id: new Date(now).toISOString().slice(0, 13) + 'Z',
		at: new Date(now).toISOString(),
		windows,
		now: {
			openPrs: inp.open.prs.filter((p) => !isBatch(p.ref)).length,
			mergeReady: ready.length,
			openBatches: inp.open.prs.filter((p) => isBatch(p.ref)).length,
			oldestMergeReadyHours: ready.length
				? round1((now - Math.min(...ready.map((p) => p.createdAt))) / HOUR)
				: null,
			mergedNotLive: ship.notLive.length,
			lastMergeHoursAgo: Number.isFinite(lastMerge) ? round1((now - lastMerge) / HOUR) : null,
			inProgress: inp.open.inProgress,
			held: inp.open.held,
			stuck: inp.open.stuck
		}
	};
}

// ---- GitHub side ---------------------------------------------------------

async function pages<T>(
	api: RestApi,
	path: string,
	stop: (row: T) => boolean,
	max = 10
): Promise<T[]> {
	const out: T[] = [];
	const sep = path.includes('?') ? '&' : '?';
	for (let page = 1; page <= max; page++) {
		const rows = await api<T[]>(`${path}${sep}per_page=100&page=${page}`);
		for (const r of rows) {
			if (stop(r)) return out;
			out.push(r);
		}
		if (rows.length < 100) break;
	}
	return out;
}

const REQUIRED = ['ci', 'visual'];

async function gather(api: RestApi, now: number): Promise<Inputs> {
	// Merges up to 48 h back, so a merge before the 24 h window that went live
	// inside it still counts.
	const since48 = now - 48 * HOUR;
	const since24 = new Date(now - WINDOWS.h24).toISOString();
	const closedPrs = await pages<PrRow>(
		api,
		'/pulls?state=closed&sort=updated&direction=desc',
		(p) => Date.parse(p.updated_at) < since48
	);

	type Commit = { sha: string; parents: unknown[]; commit: { committer: { date: string } } };
	const commits = await pages<Commit>(
		api,
		`/commits?sha=main&since=${new Date(since48).toISOString()}`,
		() => false
	);
	const builds: LiveBuild[] = [];
	for (const c of commits.filter((c) => c.parents.length > 1)) {
		const st = await api<{ statuses: { context: string; state: string; updated_at: string }[] }>(
			`/commits/${c.sha}/status`
		);
		const v = st.statuses.find((s) => s.context === 'Vercel');
		if (!v || v.state === 'pending') continue;
		builds.push({
			sha: c.sha,
			committedAt: Date.parse(c.commit.committer.date),
			at: Date.parse(v.updated_at),
			state: v.state
		});
	}

	const claims = new Map<number, number | null>();
	for (const pr of closedPrs) {
		if (!pr.merged_at || isBatch(pr.head.ref)) continue;
		for (const issue of closingIssues(pr.body)) {
			if (claims.has(issue)) continue;
			type Ev = { event: string; label?: { name: string }; created_at: string };
			const evs = await pages<Ev>(api, `/issues/${issue}/events`, () => false, 3);
			const first = evs.find((e) => e.event === 'labeled' && e.label?.name === 'in-progress');
			claims.set(issue, first ? Date.parse(first.created_at) : null);
		}
	}

	type Issue = { closed_at: string | null; state_reason?: string | null; pull_request?: unknown };
	const closedIssues = (
		await pages<Issue>(api, `/issues?state=closed&since=${since24}`, () => false)
	).filter((i) => !i.pull_request);

	const comments = await pages<ReviewComment>(
		api,
		`/issues/comments?since=${since24}&sort=created&direction=asc`,
		() => false,
		20
	);

	type Open = {
		number: number;
		head: { ref: string; sha: string };
		created_at: string;
		draft: boolean;
	};
	const openRows = await pages<Open>(api, '/pulls?state=open', () => false);
	const prs: Inputs['open']['prs'] = [];
	for (const p of openRows) {
		let ready = false;
		if (!isBatch(p.head.ref) && !p.draft) {
			const full = await api<{ mergeable_state: string }>(`/pulls/${p.number}`);
			if (full.mergeable_state === 'clean') {
				const runs = await api<{ check_runs: { name: string; conclusion: string | null }[] }>(
					`/commits/${p.head.sha}/check-runs?per_page=100`
				);
				ready = REQUIRED.every((n) =>
					runs.check_runs.some((r) => r.name === n && r.conclusion === 'success')
				);
			}
		}
		prs.push({ ref: p.head.ref, createdAt: Date.parse(p.created_at), ready });
	}
	const count = async (label: string): Promise<number> =>
		(
			await pages<{ pull_request?: unknown }>(
				api,
				`/issues?state=open&labels=${label}`,
				() => false
			)
		).length;

	return {
		now,
		closedPrs,
		builds,
		claims,
		closedIssues,
		comments,
		open: {
			prs,
			inProgress: await count('in-progress'),
			held: await count('held'),
			stuck: await count('stuck')
		}
	};
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	try {
		const { token } = await mintInstallationToken();
		const snap = snapshot(await gather(restApi(APP.repo, token), Date.now()));
		console.log(
			process.argv.includes('--pretty') ? JSON.stringify(snap, null, 2) : JSON.stringify(snap)
		);
	} catch (e) {
		console.error(`flow:metrics: ${(e as Error).message}`);
		process.exitCode = 1;
	}
}
