// What `flow:metrics` reads for the step times (#3860); the sums are in
// flow-stages.ts.
//
// The app's 5,000 calls an hour are shared by the whole crew, so what cannot
// change is read once and kept (`Kept`): a finished run's jobs, by run and
// attempt, and a ticket's or PR's timeline, by its `updated_at`.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { heldBack, issueOfBranch, waitsOn } from './dispatch.ts';
import { needsReview, REVIEW_CONTEXT, REVIEW_SETTERS } from './review-gate.ts';
import { parseReviewComment, REVIEW_COMMENTERS } from './review-record.ts';
import { TRUSTED_AUTHORS } from './status.ts';
import type { CiRun, FlowInputs, Job, LabelEvent, PrFacts, Ticket } from './flow-stages.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const FLOW_MS = 24 * HOUR;
/** Runs this much older than the window are read too: their jobs may reach into it. */
const RUN_LEAD_MS = 3 * HOUR;
/** The workflows whose jobs are the crew's test machines. */
const WORKFLOWS = ['ci.yml', 'perf.yml'] as const;
/** A row changed this recently may change again in the same second: not kept. */
const SETTLE_MS = MINUTE;

/** Answers that cannot change, in one file: one entry a line, so a commit of it stays small. */
export class Kept {
	private readonly used = new Set<string>();
	private readonly entries: Map<string, unknown>;

	constructor(entries: Record<string, unknown> = {}) {
		this.entries = new Map(Object.entries(entries));
	}
	static load(file: string): Kept {
		try {
			return new Kept(JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>);
		} catch {
			return new Kept();
		}
	}
	get<T>(key: string): T | undefined {
		if (this.entries.has(key)) this.used.add(key);
		return this.entries.get(key) as T | undefined;
	}
	set(key: string, value: unknown): void {
		this.entries.set(key, value);
		this.used.add(key);
	}
	/** Drops what this run did not use, unless a read failed and the run saw only a part. */
	save(file: string, complete: boolean): void {
		const lines = [...this.entries]
			.filter(([k]) => !complete || this.used.has(k))
			.sort(([a], [b]) => (a < b ? -1 : 1))
			.map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`);
		writeFileSync(`${file}.tmp`, `{\n${lines.join(',\n')}\n}\n`);
		renameSync(`${file}.tmp`, file);
	}
}

/** The readers `gather` already has. */
export interface Reads {
	get<T>(path: string): Promise<T | null>;
	pages<T>(path: string, stop: (row: T) => boolean, max: number): Promise<T[]>;
	each<T, R>(items: readonly T[], fn: (item: T) => Promise<R>): Promise<R[]>;
	kept: Kept;
	gaps: string[];
}

export interface RawIssue {
	number: number;
	title?: string;
	body?: string | null;
	user?: { login: string } | null;
	created_at: string;
	updated_at?: string;
	closed_at?: string | null;
	state?: string;
	labels: ({ name: string } | string)[];
	pull_request?: unknown;
}
export interface RawPr {
	number: number;
	head: { ref: string; sha: string };
	body: string | null;
	created_at: string;
	updated_at: string;
	merged_at: string | null;
	closed_at: string | null;
	draft?: boolean;
}

/** What a ticket's or PR's timeline says, as kept. */
export interface Timeline {
	labels: LabelEvent[];
	firstClosedAt: number | null;
	verdicts: PrFacts['verdicts'];
	waitsOn: Ticket['waitsOn'];
	parked: boolean;
	/** Linked PRs and when each was opened. */
	prs: { number: number; at: number }[];
}

type RawItem = {
	event: string;
	created_at?: string;
	label?: { name: string };
	user?: { login: string } | null;
	actor?: { login: string } | null;
	body?: string | null;
	source?: { issue?: RawIssue };
};

/** Tickets a PR says it closes or is part of. */
function linkedTickets(body: string | null | undefined): number[] {
	const link = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?|part\s+of)\s*:?\s+#(\d+)/gi;
	return [...(body ?? '').matchAll(link)].map((m) => Number(m[1]));
}

const parkedText = (text: string): boolean =>
	heldBack(
		{ number: 0, title: '', labels: [], body: text, comments: [], author: '' },
		new Set()
	) !== null;

/** Only the facts the sums need, so the kept file stays small. */
export function readTimeline(number: number, items: RawItem[]): Timeline {
	const out: Timeline = {
		labels: [],
		firstClosedAt: null,
		verdicts: [],
		waitsOn: [],
		parked: false,
		prs: []
	};
	for (const i of items) {
		const at = Date.parse(i.created_at ?? '');
		if (Number.isNaN(at)) continue;
		if ((i.event === 'labeled' || i.event === 'unlabeled') && i.label) {
			out.labels.push({ at, name: i.label.name, on: i.event === 'labeled' });
		} else if (i.event === 'closed') {
			out.firstClosedAt = Math.min(out.firstClosedAt ?? at, at);
		} else if (i.event === 'commented') {
			const author = i.user?.login ?? i.actor?.login ?? '';
			const body = i.body ?? '';
			const v = REVIEW_COMMENTERS.includes(author) ? parseReviewComment(body) : null;
			if (v) out.verdicts.push({ at, ...v });
			if (!TRUSTED_AUTHORS.includes(author)) continue;
			for (const n of waitsOn(body)) out.waitsOn.push({ number: n, since: at });
			out.parked ||= parkedText(body);
		} else if (i.event === 'cross-referenced') {
			const from = i.source?.issue;
			if (from?.pull_request && linkedTickets(from.body).includes(number)) {
				out.prs.push({ number: from.number, at: Date.parse(from.created_at) });
			}
		}
	}
	return out;
}

/** The timeline of a ticket or PR; null when it could not be read whole. */
export async function timelineOf(
	reads: Reads,
	row: { number: number; updated_at?: string },
	now: number
): Promise<Timeline | null> {
	const key = `timeline:${row.number}:${row.updated_at}`;
	const had = reads.kept.get<Timeline>(key);
	if (had) return had;
	const path = `/issues/${row.number}/timeline`;
	const items = await reads.pages<RawItem>(path, () => false, 5);
	if (reads.gaps.some((g) => g.includes(`${path}?`) || g.endsWith(path))) return null;
	const facts = readTimeline(row.number, items);
	if (row.updated_at && now - Date.parse(row.updated_at) > SETTLE_MS) reads.kept.set(key, facts);
	return facts;
}

type RawRun = {
	id: number;
	run_attempt?: number;
	head_sha: string;
	head_branch: string;
	event: string;
	status: string;
	created_at: string;
	updated_at: string;
};
type RawJob = {
	name: string;
	status: string;
	conclusion: string | null;
	created_at: string;
	started_at: string | null;
	completed_at: string | null;
	runner_id: number | null;
};

/** A run's jobs, less the skipped ones and a rerun's copies of jobs it did not run again. */
export function readJobs(rows: RawJob[]): Job[] {
	const time = (s: string | null): number | null => (s ? Date.parse(s) : null);
	return rows.flatMap((j): Job[] => {
		if (j.conclusion === 'skipped') return [];
		const createdAt = Date.parse(j.created_at);
		// GitHub gives a waiting job a start time too; only a machine makes it real.
		const ran = j.status === 'in_progress' || (j.status === 'completed' && Boolean(j.runner_id));
		const startedAt = ran ? time(j.started_at) : null;
		// A copy keeps its old start under the rerun's creation time. Clocks may differ by a second.
		if (startedAt !== null && startedAt < createdAt - 2000) return [];
		return [
			{
				createdAt,
				startedAt: startedAt === null ? null : Math.max(startedAt, createdAt),
				doneAt: j.status === 'completed' ? time(j.completed_at) : null,
				conclusion: j.conclusion,
				...(j.name === 'ci' || j.name === 'visual' ? { check: j.name } : {})
			}
		];
	});
}

/**
 * A finished run's jobs as kept: seconds, `[created, to its start, to its end]`, then the
 * result unless it is a success, then the check. A day of runs is some 4,000 jobs.
 */
type PackedJob = [number, number | null, number | null, string?, ('ci' | 'visual')?];
export function packJobs(jobs: Job[]): PackedJob[] {
	const gap = (from: number, to: number | null) => (to === null ? null : (to - from) / 1000);
	return jobs.map((j) => {
		const row: PackedJob = [
			j.createdAt / 1000,
			gap(j.createdAt, j.startedAt),
			gap(j.createdAt, j.doneAt)
		];
		if (j.conclusion !== 'success' || j.check) row.push(j.conclusion ?? '');
		if (j.check) row.push(j.check);
		return row;
	});
}
export function unpackJobs(rows: PackedJob[]): Job[] {
	return rows.map(([created, wait, done, conclusion = 'success', check]) => ({
		createdAt: created * 1000,
		startedAt: wait === null ? null : (created + wait) * 1000,
		doneAt: done === null ? null : (created + done) * 1000,
		conclusion: conclusion || null,
		...(check ? { check } : {})
	}));
}

export interface FlowSources {
	/** Issues and PRs updated in the scan. */
	rows: RawIssue[];
	/** PRs closed in the scan, and every open one, batches left out. */
	prs: RawPr[];
	/** Open PRs GitHub says conflict with main. */
	conflicts: ReadonlySet<number>;
}

export async function readFlow(
	reads: Reads,
	src: FlowSources,
	cutoff: number,
	now: number
): Promise<FlowInputs> {
	const { get, pages, each, kept, gaps } = reads;
	const time = (s: string | null | undefined): number | null => (s ? Date.parse(s) : null);
	const from = cutoff - FLOW_MS;
	const runsFrom = from - RUN_LEAD_MS;

	// Test runs, then the jobs of each.
	const raw = new Map<number, RawRun>();
	const list = async (query: string): Promise<void> => {
		for (let page = 1; ; page++) {
			const r = await get<{ workflow_runs?: RawRun[] }>(`${query}&per_page=100&page=${page}`);
			const rows = r?.workflow_runs ?? [];
			for (const run of rows) raw.set(run.id, run);
			if (rows.length < 100) return;
			if (page === 10) {
				gaps.push(`page cap 10 ${query}`);
				return;
			}
		}
	};
	const span = encodeURIComponent(
		`${new Date(runsFrom).toISOString()}..${new Date(cutoff).toISOString()}`
	);
	await each(WORKFLOWS, (w) => list(`/actions/workflows/${w}/runs?created=${span}`));
	// A PR may have gone green before that and merged, or still wait, today.
	const recent = src.prs.filter((p) => (time(p.closed_at) ?? cutoff) >= from);
	const seen = new Set([...raw.values()].map((r) => r.head_sha));
	const older = recent.filter((p) => Date.parse(p.created_at) < runsFrom && !seen.has(p.head.sha));
	await each(older, (p) => list(`/actions/workflows/ci.yml/runs?head_sha=${p.head.sha}`));

	const runs = await each([...raw.values()], async (r): Promise<CiRun> => {
		const over = r.status === 'completed';
		const key = `jobs:${r.id}:${r.run_attempt ?? 1}`;
		// A pending run is held back by an earlier one and has no jobs yet.
		const had = kept.get<PackedJob[]>(key);
		let jobs = r.status === 'pending' ? [] : had && unpackJobs(had);
		if (!jobs) {
			const got = await get<{ jobs: RawJob[]; total_count?: number }>(
				`/actions/runs/${r.id}/jobs?filter=all&per_page=100`
			);
			if ((got?.total_count ?? 0) > 100) gaps.push(`page cap 1 /actions/runs/${r.id}/jobs`);
			if (got) jobs = readJobs(got.jobs);
			if (got && over) kept.set(key, packJobs(jobs!));
		}
		return {
			id: r.id,
			sha: r.head_sha,
			branch: r.head_branch,
			event: r.event,
			createdAt: Date.parse(r.created_at),
			doneAt: over ? Date.parse(r.updated_at) : null,
			jobs: jobs ?? null
		};
	});

	// Tickets that moved in the window, and every open one.
	const names = (r: RawIssue): string[] =>
		r.labels.map((l) => (typeof l === 'string' ? l : l.name));
	const rows = new Map<number, RawIssue>();
	const open = await pages<RawIssue>('/issues?state=open', () => false, 10);
	for (const r of [...src.rows, ...open]) rows.set(r.number, r);
	const wanted = [...rows.values()].filter(
		(r) =>
			!r.pull_request &&
			TRUSTED_AUTHORS.includes(r.user?.login ?? '') &&
			names(r).some((l) => l === 'task' || l === 'bug') &&
			(r.state === 'open' || (time(r.closed_at) ?? cutoff) >= from)
	);
	const tickets: Ticket[] = [];
	await each(wanted, async (r) => {
		const t = await timelineOf(reads, r, now);
		if (!t) return; // The failed read is a gap already.
		const text = `${r.title ?? ''}\n${r.body ?? ''}`;
		const createdAt = Date.parse(r.created_at);
		const linked = src.prs.filter(
			(p) => issueOfBranch(p.head.ref) === r.number || linkedTickets(p.body).includes(r.number)
		);
		const prsAt = new Map(t.prs.map((p) => [p.number, p.at]));
		for (const p of linked) prsAt.set(p.number, Date.parse(p.created_at));
		tickets.push({
			number: r.number,
			createdAt,
			closedAt: time(r.closed_at),
			labels: t.labels,
			waitsOn: [...waitsOn(text).map((number) => ({ number, since: createdAt })), ...t.waitsOn],
			parked: t.parked || parkedText(text),
			prsAt: [...prsAt.values()].sort((a, b) => a - b)
		});
	});

	// When each ticket waited for closed.
	const blockers: FlowInputs['blockers'] = {};
	const waited = [...new Set(tickets.flatMap((t) => t.waitsOn.map((w) => w.number)))];
	// A number past the newest one is a typo: asking would be a 404 gap in every run.
	const newest = Math.max(0, ...rows.keys(), ...src.prs.map((p) => p.number));
	await each(waited, async (n) => {
		if (n > newest) return;
		const row = rows.get(n) ?? src.prs.find((p) => p.number === n);
		if (row) {
			blockers[n] = time(row.closed_at);
			return;
		}
		const had = kept.get<number>(`closed:${n}`);
		const at = had ?? (await get<RawIssue>(`/issues/${n}`).then((i) => i && time(i.closed_at)));
		if (at !== null && at !== undefined) kept.set(`closed:${n}`, at);
		// Not in the list of open tickets and no closing time: unread, so left out.
		if (at !== null && at !== undefined) blockers[n] = at;
	});

	const prs: PrFacts[] = [];
	await each(recent, async (p) => {
		const t = await timelineOf(reads, p, now);
		if (!t) return;
		const sha = p.head.sha;
		const passed = t.verdicts.some((v) => v.verdict === 'pass' && sha.startsWith(v.sha7));
		// A Pass carried over a refresh is only a status on the new head.
		let passAt: number | null = null;
		if (t.verdicts.length && !passed) {
			const had = kept.get<number>(`pass:${sha}`);
			type Status = {
				context: string;
				state: string;
				created_at: string;
				creator: { login: string } | null;
			};
			const all = had ? [] : await pages<Status>(`/commits/${sha}/statuses`, () => false, 3);
			const mine = all.filter(
				(s) => s.context === REVIEW_CONTEXT && REVIEW_SETTERS.includes(s.creator?.login ?? '')
			);
			// Newest first; a later refusal cancels an earlier Pass.
			passAt = had ?? (mine[0]?.state === 'success' ? Date.parse(mine[0].created_at) : null);
			if (passAt !== null && p.merged_at) kept.set(`pass:${sha}`, passAt);
		}
		let review: boolean | null = null;
		if (!p.closed_at) {
			const ask = (paths: string[]): boolean =>
				needsReview({ body: p.body ?? '', headRef: p.head.ref, paths }).needed;
			review = ask([]);
			if (!review) {
				const key = `core:${sha}`;
				let paths = kept.get<string[]>(key);
				if (!paths) {
					type File = { filename: string; previous_filename?: string };
					const path = `/pulls/${p.number}/files`;
					const files = await pages<File>(path, () => false, 10);
					if (!gaps.some((g) => g.includes(`${path}?`))) {
						paths = files
							.flatMap((f) => [f.filename, f.previous_filename ?? ''])
							.filter((f) => f.startsWith('src/core/'))
							.slice(0, 1);
						kept.set(key, paths);
					}
				}
				review = paths ? ask(paths) : null;
			}
		}
		prs.push({
			number: p.number,
			branch: p.head.ref,
			headSha: sha,
			createdAt: Date.parse(p.created_at),
			mergedAt: time(p.merged_at),
			closedAt: time(p.closed_at),
			draft: p.draft ?? false,
			labels: t.labels,
			verdicts: t.verdicts,
			passAt,
			needsReview: review,
			conflict: src.conflicts.has(p.number)
		});
	});

	const byNumber = (a: { number: number }, b: { number: number }): number => a.number - b.number;
	return {
		runsFrom,
		runs: runs.sort((a, b) => a.id - b.id),
		tickets: tickets.sort(byNumber),
		blockers,
		prs: prs.sort(byNumber)
	};
}
