// Keel's measurement (Decision 0020, #1883; keel-playbook §2): one versioned
// JSON line of the pipeline's flow per run, for `keel-data/metrics.jsonl`.
//
//   npm run -s flow:metrics                           # cutoff = now, to the minute
//   npm run -s flow:metrics -- --cutoff 2026-12-17T08:00Z
//   npm run -s flow:metrics -- --save-inputs in.json  # also stores what it read
//   npm run -s flow:metrics -- --replay in.json       # same inputs, same line
//   npm run -s flow:metrics -- --kept <file>          # what it read once, kept here
//   ... --pretty
//
// Finished jobs and unchanged timelines are read once and kept, by default under
// `node_modules/.cache`. A run from a fresh clone passes `--kept` with a file it
// commits, such as `flow-kept.json` on `keel-data`. The last line, on stderr,
// says how many GitHub calls the run made.
//
// Read-only (GET only), through the Robotech Runner app token. Windows are
// half-open, `[cutoff − d, cutoff)`; nothing at or after the cutoff counts.
//
// What counts, per 6 h and 24 h window:
//
//   - shipped: distinct original issues at their first *verified* live
//     release. Live means the release gate's `release` job logged
//     `promoted … to production` or `… is already production` for a sha
//     (tools/release/run.ts), at that job's finish time. A Vercel status
//     alone is never live. The release must contain the merge of a PR that
//     closes the issue (GitHub compare: the live sha is ahead of or identical
//     to the merge commit). An issue closed before the first merge this scan
//     sees is a repeat closure, never credited again.
//     A `decision` card a PR body names is never a shipment.
//   - merges: member PRs merged (batch PRs `batch/…` never count).
//   - mergedUnverified: merges in the window with no verified release yet.
//   - builds: Vercel commit statuses on main merge commits (what the sweep's
//     deploy cap is about); failedReleases from the release job (a skipped
//     or cancelled job, cancel-in-progress, is no release at all).
//   - reviews: verdict comments from REVIEW_COMMENTERS carrying the
//     follow-up-done marker (`parseReviewComment`), and the rework rate.
//   - cycle: claim to live and creation to live, hours, with sample sizes.
//     The claim is the first time `in-progress` was added (a renewal never
//     moves it). No claim event: counted under `unknown`.
//
// `now` is state at the cutoff (open PRs, clean and green ones, PRs whose
// mergeability GitHub had not computed, labelled issues and PRs). It is read
// when the run reads it, so with a past --cutoff `now.live` is true: live
// state, not state at the cutoff.
//
// `steps` is the wait at each step, in minutes, per window and at the cutoff
// (#3860); flow-stages.ts says what each one counts. It is null for inputs saved
// before it existed. Not measured, listed in `notMeasured`: the rest of
// playbook §2, and the step times GitHub does not show.
//
// Coverage: every read that failed, 404'd or hit its page cap is a gap in
// `coverage.gaps`, and `coverage.partial` is then true. A partial snapshot
// cannot establish a stall, a target miss or free capacity. With no verified
// release in the 48 h scan, a merge unverified since before it is unseen: that
// is a gap too, so a stalled release gate never reads as a quiet one.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { APP, mintInstallationToken } from './app-token.ts';
import { Kept, readFlow, timelineOf, type RawIssue, type RawPr, type Reads } from './flow-reads.ts';
import { percentile, stages, type FlowInputs, type Stages } from './flow-stages.ts';
import { countCalls, type Send } from './github-calls.ts';
import { BATCH_PREFIX } from './merge-batch.ts';
import { parseReviewComment, REVIEW_COMMENTERS } from './review-record.ts';

export const SCHEMA = 1;
const HOUR = 3_600_000;
export const WINDOWS = { h6: 6 * HOUR, h24: 24 * HOUR } as const;
type WindowKey = keyof typeof WINDOWS;
/** How far back merges and releases are read, so a 24 h window sees releases of older merges. */
export const SCAN_MS = 48 * HOUR;
/** A commit this old with no build gets none: the morning deploy is at most 8 h after its merge. */
const NO_BUILD_MS = 12 * HOUR;
/** `now` read more than this after the cutoff is live state, not state at it. */
const LIVE_SLACK_MS = 5 * 60_000;
export const STALE_GAP = 'no verified release in the 48 h scan: older unverified merges unseen';
/** Closed before the first merge seen by more than this: a repeat closure. */
const REPEAT_SLACK_MS = 5 * 60_000;

export const NOT_MEASURED = [
	'when a conflict began',
	'when a reviewer started',
	'CI first-pass by head',
	'repeat reviews per PR',
	'conflicts per attempt',
	'split parents',
	'worker-hours per shipment'
] as const;

// ---- Inputs: plain and serialisable, what a replay stores -------------------

export interface MergedPr {
	number: number;
	mergedAt: number;
	mergeSha: string;
	issues: number[];
}

export interface Release {
	sha: string;
	/** When the release job finished, epoch ms. */
	at: number;
	ok: boolean;
}

export interface IssueFacts {
	number: number;
	createdAt: number | null;
	/** First time `in-progress` was added; null if never seen. */
	claimAt: number | null;
	/** First `closed` event; null if never closed. */
	firstClosedAt: number | null;
	/** Labelled `decision`: a card, never a shipment. */
	decision?: boolean;
}

export type LabelCounts = Record<'in-progress' | 'held' | 'stuck', { issues: number; prs: number }>;

export interface Inputs {
	schema: number;
	cutoff: number;
	merged: MergedPr[];
	releases: Release[];
	/** `${mergeSha}..${liveSha}` → whether the live sha contains the merge. */
	contains: Record<string, boolean>;
	issues: IssueFacts[];
	builds: { sha: string; at: number; state: string }[];
	reviews: { at: number; verdict: 'pass' | 'changes' }[];
	open: {
		prs: { number: number; createdAt: number; ready: boolean | null }[];
		labels: LabelCounts;
	};
	gaps: string[];
	/** When the `now` block was read, epoch ms; absent in older saved inputs. */
	nowReadAt?: number;
	/** What the step times come from (#3860); absent in older saved inputs. */
	flow?: FlowInputs;
}

// ---- Pure half ---------------------------------------------------------------

export const isBatch = (ref: string): boolean => ref.startsWith(BATCH_PREFIX);

/** Issues a PR body closes (`Closes #12`, `fixes: #3`). */
export function closingIssues(body: string | null): number[] {
	if (!body) return [];
	const out = new Set<number>();
	for (const m of body.matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+#(\d+)/gi)) {
		out.add(Number(m[1]));
	}
	return [...out];
}

/** What a finished `release` job's conclusion means: `log` is read for the outcome. */
export function releaseJob(conclusion: string | null): 'none' | 'failed' | 'log' {
	if (conclusion === 'skipped' || conclusion === 'cancelled') return 'none';
	return conclusion === 'success' ? 'log' : 'failed';
}

/** Half-open: `[cutoff − d, cutoff)`. */
export function inWindow(t: number | null, cutoff: number, key: WindowKey): boolean {
	return t !== null && t < cutoff && t >= cutoff - WINDOWS[key];
}

const round1 = (h: number | null): number | null => (h === null ? null : Math.round(h * 10) / 10);
export const containsKey = (mergeSha: string, liveSha: string): string => `${mergeSha}..${liveSha}`;

/** The first verified release before the cutoff that contains this merge, or null. */
export function firstLive(pr: MergedPr, inp: Inputs): number | null {
	const live = inp.releases
		.filter((r) => r.ok && r.at < inp.cutoff && r.at >= pr.mergedAt)
		.sort((a, b) => a.at - b.at || a.sha.localeCompare(b.sha));
	for (const r of live) if (inp.contains[containsKey(pr.mergeSha, r.sha)]) return r.at;
	return null;
}

export interface Shipment {
	issue: number;
	pr: number;
	live: number;
	claimAt: number | null;
	createdAt: number | null;
}

/** Each original issue once, at its first verified live release. */
export function shipments(inp: Inputs): {
	shipped: Shipment[];
	repeats: Map<number, number>;
	unverified: MergedPr[];
} {
	const facts = new Map(inp.issues.map((i) => [i.number, i]));
	const merged = inp.merged
		.filter((p) => p.mergedAt < inp.cutoff)
		.sort((a, b) => a.mergedAt - b.mergedAt || a.number - b.number);
	const firstMerge = new Map<number, number>();
	for (const p of merged)
		for (const n of p.issues) if (!firstMerge.has(n)) firstMerge.set(n, p.mergedAt);

	const best = new Map<number, Shipment>();
	/** Issue → when the repeat closure merged. */
	const repeats = new Map<number, number>();
	const unverified: MergedPr[] = [];
	for (const pr of merged) {
		const live = firstLive(pr, inp);
		if (live === null) unverified.push(pr);
		for (const n of pr.issues) {
			const f = facts.get(n);
			if (f?.decision) continue;
			const closed = f?.firstClosedAt ?? null;
			if (closed !== null && closed < firstMerge.get(n)! - REPEAT_SLACK_MS) {
				if (!repeats.has(n)) repeats.set(n, pr.mergedAt);
				continue;
			}
			if (live === null) continue;
			const prev = best.get(n);
			if (!prev || live < prev.live) {
				best.set(n, {
					issue: n,
					pr: pr.number,
					live,
					claimAt: f?.claimAt ?? null,
					createdAt: f?.createdAt ?? null
				});
			}
		}
	}
	const shipped = [...best.values()].sort((a, b) => a.live - b.live || a.issue - b.issue);
	return { shipped, repeats, unverified };
}

export interface WindowStats {
	shipped: number;
	merges: number;
	mergedUnverified: number;
	builds: number;
	failedReleases: number;
	repeatClosures: number;
	reviews: { pass: number; changes: number; reworkRate: number | null };
	claimToLiveHours: { p50: number | null; p90: number | null; n: number; unknown: number };
	creationToLiveHours: { p50: number | null; n: number };
}

export interface Snapshot {
	schema: number;
	id: string;
	cutoff: string;
	windows: Record<WindowKey, WindowStats>;
	now: {
		openPrs: number;
		cleanGreen: number;
		mergeabilityUnknown: number;
		oldestCleanGreenHours: number | null;
		oldestUnverifiedMergeHours: number | null;
		lastMergeHoursAgo: number | null;
		labelled: LabelCounts;
		/** Read after the cutoff (a past --cutoff): live state, not state at the cutoff. */
		live: boolean;
	};
	coverage: { partial: boolean; gaps: string[] };
	/** The wait at each step (#3860); null for inputs saved before it. */
	steps: Stages | null;
	notMeasured: readonly string[];
}

export function snapshot(inp: Inputs): Snapshot {
	const { cutoff } = inp;
	const ship = shipments(inp);
	const windows = {} as Snapshot['windows'];
	for (const key of Object.keys(WINDOWS) as WindowKey[]) {
		const shipped = ship.shipped.filter((s) => inWindow(s.live, cutoff, key));
		const claim = shipped.flatMap((s) => (s.claimAt === null ? [] : [(s.live - s.claimAt) / HOUR]));
		const created = shipped.flatMap((s) =>
			s.createdAt === null ? [] : [(s.live - s.createdAt) / HOUR]
		);
		const reviews = inp.reviews.filter((r) => inWindow(r.at, cutoff, key));
		const pass = reviews.filter((r) => r.verdict === 'pass').length;
		const changes = reviews.length - pass;
		windows[key] = {
			shipped: shipped.length,
			merges: inp.merged.filter((p) => inWindow(p.mergedAt, cutoff, key)).length,
			mergedUnverified: ship.unverified.filter((p) => inWindow(p.mergedAt, cutoff, key)).length,
			builds: inp.builds.filter((b) => inWindow(b.at, cutoff, key)).length,
			failedReleases: inp.releases.filter((r) => !r.ok && inWindow(r.at, cutoff, key)).length,
			repeatClosures: [...ship.repeats.values()].filter((t) => inWindow(t, cutoff, key)).length,
			reviews: {
				pass,
				changes,
				reworkRate: reviews.length === 0 ? null : Math.round((changes / reviews.length) * 100) / 100
			},
			claimToLiveHours: {
				p50: round1(percentile(claim, 50)),
				p90: round1(percentile(claim, 90)),
				n: claim.length,
				unknown: shipped.length - claim.length
			},
			creationToLiveHours: { p50: round1(percentile(created, 50)), n: created.length }
		};
	}
	const open = inp.open.prs.filter((p) => p.createdAt < cutoff);
	const ready = open.filter((p) => p.ready === true);
	const merges = inp.merged.filter((p) => p.mergedAt < cutoff).map((p) => p.mergedAt);
	const hoursSince = (t: number): number | null => round1((cutoff - t) / HOUR);
	const gaps = [...inp.gaps];
	const verified = inp.releases.some((r) => r.ok && r.at < cutoff && r.at >= cutoff - SCAN_MS);
	if (!verified) gaps.push(STALE_GAP);
	return {
		schema: SCHEMA,
		id: new Date(cutoff).toISOString().slice(0, 13) + 'Z',
		cutoff: new Date(cutoff).toISOString(),
		windows,
		now: {
			openPrs: open.length,
			cleanGreen: ready.length,
			mergeabilityUnknown: open.filter((p) => p.ready === null).length,
			oldestCleanGreenHours: ready.length
				? hoursSince(Math.min(...ready.map((p) => p.createdAt)))
				: null,
			oldestUnverifiedMergeHours: ship.unverified.length
				? hoursSince(Math.min(...ship.unverified.map((p) => p.mergedAt)))
				: null,
			lastMergeHoursAgo: merges.length ? hoursSince(Math.max(...merges)) : null,
			labelled: inp.open.labels,
			live: inp.nowReadAt !== undefined && inp.nowReadAt - cutoff > LIVE_SLACK_MS
		},
		coverage: { partial: gaps.length > 0, gaps: gaps.sort() },
		steps: inp.flow
			? stages(
					inp.flow,
					inp.merged.map((p) => ({ mergedAt: p.mergedAt, live: firstLive(p, inp) })),
					cutoff,
					WINDOWS
				)
			: null,
		notMeasured: inp.flow ? NOT_MEASURED : [...NOT_MEASURED, 'step times (older saved inputs)']
	};
}

/** The release a `release` job log states, or null if it promoted nothing. */
export function releaseOutcome(log: string): 'promoted' | 'already-production' | null {
	if (/\bpromoted \S+ to production\b/.test(log)) return 'promoted';
	if (/\bis already production\b/.test(log)) return 'already-production';
	return null;
}

/**
 * The commit a `release` job checked, from its log. The run itself carries
 * main's head at the time, which may be newer than what went live (#3066).
 */
export function releasedSha(log: string): string | null {
	return /\b([0-9a-f]{40}): check\b/.exec(log)?.[1] ?? null;
}

// ---- GitHub side -------------------------------------------------------------

export type Http = (path: string) => Promise<{ status: number; headers: Headers; text: string }>;

/**
 * GETs with backoff. A 403/429 rate limit waits for Retry-After, or for the
 * reset only when `x-ratelimit-remaining` is 0, else backs off from a minute
 * (a secondary limit). A 5xx or a rejected fetch (ECONNRESET, DNS) retries
 * from 5 s. Whatever still fails is a `failed <path>` gap, never a crash.
 */
export function reader(
	http: Http,
	gaps: string[],
	wait: (ms: number) => Promise<unknown> = sleep,
	now: () => number = Date.now
) {
	// The hourly limit ran out and comes back too late to wait for: every further
	// read would only be refused, so none is sent (#3860).
	let spentOut = false;
	async function get<T>(path: string, raw = false): Promise<T | null> {
		if (spentOut) {
			gaps.push(`failed ${path}`);
			return null;
		}
		for (let attempt = 0; attempt < 4; attempt++) {
			let res: Awaited<ReturnType<Http>>;
			try {
				res = await http(path);
			} catch {
				if (attempt < 3) await wait(2 ** attempt * 5000);
				continue;
			}
			if (res.status >= 200 && res.status < 300) {
				return (raw ? res.text : JSON.parse(res.text)) as T;
			}
			if (res.status === 404 || res.status === 410) {
				gaps.push(`${res.status} ${path}`);
				return null;
			}
			const limited =
				res.status === 429 ||
				(res.status === 403 &&
					(res.headers.get('retry-after') !== null ||
						res.headers.get('x-ratelimit-remaining') === '0' ||
						/rate limit/i.test(res.text)));
			if (!limited && res.status < 500) break;
			const after = Number(res.headers.get('retry-after'));
			const spent = res.headers.get('x-ratelimit-remaining') === '0';
			const reset = spent ? Number(res.headers.get('x-ratelimit-reset')) * 1000 - now() : 0;
			const ms =
				after > 0 ? after * 1000 : reset > 0 ? reset : 2 ** attempt * (limited ? 60_000 : 5000);
			if (ms > 5 * 60_000) {
				spentOut ||= spent;
				break;
			}
			await wait(ms);
		}
		gaps.push(`failed ${path}`);
		return null;
	}
	/**
	 * Pages until `stop` or a short page; reaching the cap is a gap. `reread`,
	 * for a listing sorted by update time: after more than one page, page 1 is
	 * read again, since a row updated mid-scan jumps there from a later page.
	 * The caller dedupes.
	 */
	async function pages<T>(
		path: string,
		stop: (row: T) => boolean,
		max: number,
		opts: { reread?: boolean } = {}
	): Promise<T[]> {
		const out: T[] = [];
		const sep = path.includes('?') ? '&' : '?';
		const url = (page: number): string => `${path}${sep}per_page=100&page=${page}`;
		let read = 0;
		const done = async (): Promise<T[]> => {
			if (opts.reread && read > 1) {
				for (const r of (await get<T[]>(url(1))) ?? []) if (!stop(r)) out.push(r);
			}
			return out;
		};
		for (let page = 1; page <= max; page++) {
			const rows = await get<T[]>(url(page));
			if (rows === null) return done();
			read++;
			for (const r of rows) {
				if (stop(r)) return done();
				out.push(r);
			}
			if (rows.length < 100) return done();
		}
		gaps.push(`page cap ${max} ${path}`);
		return done();
	}
	return { get, pages };
}

/** Independent reads in flight at once: GitHub asks clients to stay well under 100. */
export const READERS = 8;
/** Runs `fn` over `items`, at most `limit` at a time; results keep the order of `items`. */
export async function mapLimit<T, R>(
	items: readonly T[],
	limit: number,
	fn: (item: T) => Promise<R>
): Promise<R[]> {
	const out = new Array<R>(items.length);
	let next = 0;
	const worker = async (): Promise<void> => {
		while (next < items.length) {
			const i = next++;
			out[i] = await fn(items[i]!);
		}
	};
	await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
	return out;
}

/** Immutable answers (a finished job's outcome, a compare of two shas), kept across runs. */
const CACHE_FILE = 'node_modules/.cache/flow-metrics.json';
export async function gather(
	http: Http,
	cutoff: number,
	now: () => number = Date.now,
	keptFile: string = CACHE_FILE
): Promise<Inputs> {
	const gaps: string[] = [];
	const { get, pages } = reader(http, gaps);
	const kept = Kept.load(keptFile);
	const reads: Reads = {
		get,
		pages,
		each: (items, fn) => mapLimit(items, READERS, fn),
		kept,
		gaps
	};
	const scanStart = cutoff - SCAN_MS;
	const iso = (t: number): string => new Date(t).toISOString();
	const time = (s: string | null | undefined): number | null => (s ? Date.parse(s) : null);

	// Merged member PRs, deduplicated by number (rows move between pages
	// while they are paged by update time, so page 1 is read again at the end).
	type Pr = RawPr & { merge_commit_sha: string | null };
	const closed = await pages<Pr>(
		'/pulls?state=closed&sort=updated&direction=desc',
		(p) => Date.parse(p.updated_at) < scanStart,
		20,
		{ reread: true }
	);
	const byNumber = new Map<number, MergedPr>();
	for (const p of closed) {
		const at = time(p.merged_at);
		if (at === null || at < scanStart || at >= cutoff) continue;
		if (isBatch(p.head.ref) || !p.merge_commit_sha) continue;
		byNumber.set(p.number, {
			number: p.number,
			mergedAt: at,
			mergeSha: p.merge_commit_sha,
			issues: closingIssues(p.body)
		});
	}
	const merged = [...byNumber.values()].sort((a, b) => a.number - b.number);

	// Verified releases: the release gate's `release` job promoted the sha,
	// or found its deployment already production.
	type Run = {
		id: number;
		run_attempt?: number;
		head_sha: string;
		status: string;
		conclusion: string | null;
		created_at: string;
	};
	type Job = { id: number; conclusion: string | null; completed_at: string | null };
	const created = encodeURIComponent(`${iso(scanStart)}..${iso(cutoff)}`);
	const runs = new Map<number, Run>();
	for (let page = 1; ; page++) {
		const r = await get<{ workflow_runs: Run[] }>(
			`/actions/workflows/release.yml/runs?per_page=100&page=${page}&created=${created}`
		);
		if (!r) break;
		for (const run of r.workflow_runs) runs.set(run.id, run);
		if (r.workflow_runs.length < 100) break;
		if (page === 10) {
			gaps.push('page cap 10 release runs');
			break;
		}
	}
	const releases: Release[] = [];
	const ordered = [...runs.values()].sort((a, b) => a.id - b.id);
	await mapLimit(ordered, READERS, async (run) => {
		// A skipped run is one whose every job was skipped, `release` included:
		// most runs, since the gate starts on every commit status (#2856).
		if (run.status !== 'completed' || run.conclusion === 'skipped') return;
		const ran = `release:${run.id}:${run.run_attempt ?? 1}`;
		let job = kept.get<Job | null>(ran);
		if (job === undefined) {
			const jobs = await get<{ jobs: (Job & { name: string })[] }>(`/actions/runs/${run.id}/jobs`);
			if (!jobs) return;
			const found = jobs.jobs.find((j) => j.name === 'release');
			job = found
				? { id: found.id, conclusion: found.conclusion, completed_at: found.completed_at }
				: null;
			kept.set(ran, job);
		}
		if (!job || !job.completed_at) return;
		const kind = releaseJob(job.conclusion);
		if (kind === 'none') return;
		const at = Date.parse(job.completed_at);
		if (at >= cutoff) return;
		if (kind === 'failed') {
			releases.push({ sha: run.head_sha, at, ok: false });
			return;
		}
		const key = `log:${job.id}`;
		let outcome = kept.get<string | null>(key);
		if (outcome === undefined) {
			const log = await get<string>(`/actions/jobs/${job.id}/logs`, true);
			if (log === null) return;
			outcome = releaseOutcome(log);
			kept.set(key, outcome);
			kept.set(`sha:${job.id}`, releasedSha(log));
		}
		// Runs cached without a sha predate #3066, when only main's head shipped.
		const sha = kept.get<string | null>(`sha:${job.id}`) ?? run.head_sha;
		if (outcome) releases.push({ sha, at, ok: true });
	});
	releases.sort((a, b) => a.at - b.at || a.sha.localeCompare(b.sha));

	// Containment by ancestry: for each merge, releases after it in time
	// order until one contains it (main moves forward, so usually the first).
	const contains: Record<string, boolean> = {};
	await mapLimit(merged, READERS, async (pr) => {
		for (const r of releases) {
			if (!r.ok || r.at < pr.mergedAt) continue;
			const key = containsKey(pr.mergeSha, r.sha);
			let yes = kept.get<boolean>(`cmp:${key}`);
			if (yes === undefined) {
				const cmp = await get<{ status: string }>(`/compare/${pr.mergeSha}...${r.sha}`);
				if (cmp === null) break;
				yes = cmp.status === 'ahead' || cmp.status === 'identical';
				kept.set(`cmp:${key}`, yes);
			}
			contains[key] = yes;
			if (yes) break;
		}
	});

	// Issue facts: creation, first claim, first close.
	const numbers = [...new Set(merged.flatMap((p) => p.issues))].sort((a, b) => a - b);
	// A ticket its PR closed was updated in the scan, so the list has nearly all
	// of them in a few reads; one it lacks is read alone (#2856).
	const rows = await pages<RawIssue>(
		`/issues?state=all&sort=updated&direction=desc&since=${iso(scanStart)}`,
		() => false,
		20
	);
	const listed = new Map(rows.map((r) => [r.number, r]));
	const issues = await mapLimit(numbers, READERS, async (n): Promise<IssueFacts> => {
		const issue = listed.get(n) ?? (await get<RawIssue>(`/issues/${n}`));
		const line = issue ? await timelineOf(reads, issue, now()) : null;
		const claims = (line?.labels ?? []).filter((e) => e.on && e.name === 'in-progress');
		return {
			number: n,
			createdAt: time(issue?.created_at),
			claimAt: claims.length ? Math.min(...claims.map((e) => e.at)) : null,
			firstClosedAt: line?.firstClosedAt ?? null,
			...(issue?.labels.some((l) => (typeof l === 'string' ? l : l.name) === 'decision')
				? { decision: true }
				: {})
		};
	});

	// Production builds: Vercel statuses on main's merge commits.
	type Commit = { sha: string; parents: unknown[]; commit: { committer: { date: string } } };
	const commits = await pages<Commit>(
		`/commits?sha=main&since=${iso(scanStart)}&until=${iso(cutoff)}`,
		() => false,
		// Branch commits come along with main's merges: ~500 in 48 h.
		20
	);
	type Status = { context: string; state: string; updated_at: string };
	const builds: Inputs['builds'] = [];
	const merges = commits.filter((c) => c.parents.length > 1);
	await mapLimit(merges, READERS, async (c) => {
		// A finished build is final, and so is none on a commit past its night (#3860).
		const key = `vercel:${c.sha}`;
		let build = kept.get<[number, string] | null>(key);
		if (build === undefined) {
			const st = await get<{ statuses: Status[] }>(`/commits/${c.sha}/status`);
			if (!st) return;
			const v = st.statuses.find((s) => s.context === 'Vercel');
			build = v && v.state !== 'pending' ? [Date.parse(v.updated_at), v.state] : null;
			const old = now() - Date.parse(c.commit.committer.date) > NO_BUILD_MS;
			if (build || (!v && old)) kept.set(key, build);
		}
		if (build && build[0] < cutoff) builds.push({ sha: c.sha, at: build[0], state: build[1] });
	});
	builds.sort((a, b) => a.at - b.at || a.sha.localeCompare(b.sha));

	// Review verdicts, newest first, from trusted authors only.
	type Comment = { id: number; user: { login: string } | null; body: string; created_at: string };
	const since24 = cutoff - WINDOWS.h24;
	const comments = await pages<Comment>(
		`/issues/comments?sort=created&direction=desc&since=${iso(since24)}`,
		(c) => Date.parse(c.created_at) < since24,
		30
	);
	const seen = new Set<number>();
	const reviews: Inputs['reviews'] = [];
	for (const c of comments) {
		if (seen.has(c.id) || !REVIEW_COMMENTERS.includes(c.user?.login ?? '')) continue;
		seen.add(c.id);
		const v = parseReviewComment(c.body);
		const at = Date.parse(c.created_at);
		if (v && at < cutoff) reviews.push({ at, verdict: v.verdict });
	}
	reviews.sort((a, b) => a.at - b.at);

	// State now, read live (`nowReadAt`). GitHub computes mergeability lazily:
	// retry once, else unknown.
	const nowReadAt = now();
	type Checks = { check_runs: { name: string; conclusion: string | null }[] };
	const openRows = await pages<RawPr>('/pulls?state=open', () => false, 5);
	const prs: Inputs['open']['prs'] = [];
	const conflicts = new Set<number>();
	for (const p of openRows) {
		if (isBatch(p.head.ref) || p.draft) continue;
		let state: string | undefined;
		for (let i = 0; i < 2; i++) {
			state = (await get<{ mergeable_state: string }>(`/pulls/${p.number}`))?.mergeable_state;
			if (state && state !== 'unknown') break;
			if (i === 0) await sleep(2000);
		}
		if (state === 'dirty') conflicts.add(p.number);
		let ready: boolean | null = null;
		if (state && state !== 'unknown') {
			ready = false;
			if (state === 'clean') {
				const runs = await get<Checks>(`/commits/${p.head.sha}/check-runs?per_page=100`);
				ready = runs
					? ['ci', 'visual'].every((n) =>
							runs.check_runs.some((r) => r.name === n && r.conclusion === 'success')
						)
					: null;
			}
		}
		prs.push({ number: p.number, createdAt: Date.parse(p.created_at), ready });
	}
	prs.sort((a, b) => a.number - b.number);
	const labels = {} as LabelCounts;
	for (const l of ['in-progress', 'held', 'stuck'] as const) {
		const rows = await pages<{ pull_request?: unknown }>(
			`/issues?state=open&labels=${l}`,
			() => false,
			5
		);
		labels[l] = {
			issues: rows.filter((r) => !r.pull_request).length,
			prs: rows.filter((r) => r.pull_request).length
		};
	}

	// A PR closed while this ran is in both lists; the later read wins.
	const known = new Map([...closed, ...openRows].map((p) => [p.number, p]));
	const flow = await readFlow(
		reads,
		{ rows, prs: [...known.values()].filter((p) => !isBatch(p.head.ref)), conflicts },
		cutoff,
		nowReadAt
	);

	try {
		mkdirSync(dirname(keptFile), { recursive: true });
		kept.save(keptFile, gaps.length === 0);
	} catch (e) {
		// It only costs the next run more reads, but a file meant for keel-data should not go missing.
		console.error(`flow:metrics: ${keptFile} not saved: ${(e as Error).message}`);
	}
	return {
		schema: SCHEMA,
		cutoff,
		merged,
		releases,
		contains,
		issues,
		builds,
		reviews,
		open: { prs, labels },
		gaps: gaps.sort(),
		nowReadAt,
		flow
	};
}

function httpFor(token: string, send: Send): Http {
	return async (path) => {
		const res = await send(`https://api.github.com/repos/${APP.repo}${path}`, {
			headers: {
				Accept: 'application/vnd.github+json',
				Authorization: `Bearer ${token}`,
				'X-GitHub-Api-Version': '2022-11-28',
				'User-Agent': 'robotech-flow-metrics'
			}
		});
		return { status: res.status, headers: res.headers, text: await res.text() };
	};
}

/** `--cutoff <ISO>`, else now rounded down to the minute. */
export function parseCutoff(args: string[], now: number): number {
	const i = args.indexOf('--cutoff');
	if (i < 0) return Math.floor(now / 60_000) * 60_000;
	const v = Date.parse(args[i + 1] ?? '');
	if (Number.isNaN(v))
		throw new Error(`--cutoff needs an ISO time, got ${args[i + 1] ?? 'nothing'}`);
	return v;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	try {
		const args = process.argv.slice(2);
		const arg = (name: string): string | undefined => {
			const i = args.indexOf(name);
			return i < 0 ? undefined : args[i + 1];
		};
		const replay = arg('--replay');
		let inputs: Inputs;
		if (replay) {
			inputs = JSON.parse(readFileSync(replay, 'utf8')) as Inputs;
		} else {
			const { token } = await mintInstallationToken();
			const calls = countCalls();
			inputs = await gather(
				httpFor(token, calls.send),
				parseCutoff(args, Date.now()),
				Date.now,
				arg('--kept')
			);
			console.error(calls.line());
		}
		const save = arg('--save-inputs');
		if (save) writeFileSync(save, JSON.stringify(inputs));
		const snap = snapshot(inputs);
		console.log(args.includes('--pretty') ? JSON.stringify(snap, null, 2) : JSON.stringify(snap));
	} catch (e) {
		console.error(`flow:metrics: ${(e as Error).message}`);
		process.exitCode = 1;
	}
}
