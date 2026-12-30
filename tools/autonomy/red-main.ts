// A red `ci` on main files a bug (#1536).
//
// The merge sweep looks back over main's last day of merges and every open
// PR's head. A `ci` run that ended `failure` on main files one `bug` + `high`
// naming the merge, the run and the failing test; a repeat of a test that an
// open red-ci bug already names, or a red PR run on such a test, comments on
// that bug instead, so a flake's real count shows. A `cancelled` run counts for
// nothing (#1443). A run is reported once: its id rides in a
// `<!-- red-ci-run: <id> -->` marker in the bug's body or comment, and the
// test in a `<!-- red-ci-test: <key> -->` marker in the bug's body.
//
// A red main run of a test that a bug closed after that merge landed is
// already fixed (#1655): the run tested the code before the fix, so it files
// and comments nothing. The bug may be a closed red-ci bug (its marker) or one
// filed by hand by the owner, naming the test's file and its name in prose.
//
// A red `visual` on main reports the same way (#2620): the latest `visual` run
// is red when a `visual <shard>` or `visual shadows` job failed; its key is
// `<job> > <shot>` for each `FAIL <shot>:` line in the log, else `job: <job>`.
// Its run id shares the workflow run's number with `ci`, so it rides in a
// `<!-- red-visual-run: <id> -->` marker and is tracked apart from `ci`'s.
//
// Failing test names come from the failed jobs' logs (`actions: read`); with no
// log, the key is the failing job's name. Runs on plain Node (erasable
// TypeScript); the merge-sweep types are imported as types only. The sweep
// calls it; `npx tsx tools/autonomy/merge-sweep.ts --dry-run` runs only this pass and
// writes nothing.
import { plainFetch, type Send } from './github-calls.ts';
import type { CheckRun, MainCommit, OpenPr, SweepDeps } from './merge-sweep.ts';

const DAY_MS = 24 * 3_600_000;
const CI_WORKFLOW_PATH = '.github/workflows/ci.yml';
/** A `ci.yml` run finished longer ago than this has been read by many sweeps (#3929). */
const SETTLED_MS = 3 * 3_600_000;
const MAX_TESTS = 5;
/** Bugs filed per sweep: the first live run must not back-fill a whole day at once. */
export const MAX_FILINGS = 2;
/** Only these may write the markers the sweep reads: the repo is public. */
export const TRUSTED_AUTHORS: readonly string[] = ['robotech-runner[bot]', 'github-actions[bot]'];

/** A row of text with its author, as GitHub returns issue bodies and comments. */
export interface Authored {
	login: string | null;
	body: string;
}

export const isTrustedAuthor = (login: string | null): boolean =>
	login !== null && TRUSTED_AUTHORS.includes(login);

/** The run ids named by markers in text the sweep itself wrote; a stranger's marker counts for nothing. */
export function trustedRunIds(rows: Authored[]): number[] {
	return rows.filter((r) => isTrustedAuthor(r.login)).flatMap((r) => runsNamedBy(r.body));
}

/** main's first-parent chain from its head, oldest first: branch commits are not main's merges. */
export function firstParentChain(headSha: string, commits: MainCommit[]): MainCommit[] {
	const bySha = new Map(commits.map((c) => [c.sha, c]));
	const chain: MainCommit[] = [];
	for (let c = bySha.get(headSha); c && chain.length <= commits.length;) {
		chain.push(c);
		c = c.parents[0] ? bySha.get(c.parents[0]) : undefined;
	}
	return chain.reverse();
}

/** `key` as a Markdown code span that a backtick in it cannot break, with no live @mention. */
export function code(key: string): string {
	const text = key.replace(/@/g, '@\u200b').replace(/\s+/g, ' ');
	const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((m) => m.length));
	const fence = '`'.repeat(longest + 1);
	return `${fence} ${text} ${fence}`;
}

export interface RedBug {
	number: number;
	body: string;
}

/** A closed `bug` by a trusted author or the repo owner, and when it closed. */
export interface ClosedBug {
	number: number;
	body: string;
	closedAt: string;
}

/**
 * Whether a bug's body names a test key: its marker, or (filed by hand) the
 * test's file and its last name both in the text. A job-name key matches only
 * by marker, as any failure of that job would match it.
 */
export function namesTest(body: string, key: string): boolean {
	if (testsNamedBy(body).includes(key)) return true;
	if (key.startsWith('job: ')) return false;
	const parts = key.split(' > ');
	return body.includes(parts[0]!) && body.includes(parts[parts.length - 1]!);
}

/** One `ci.yml` push run on `main`, as the workflow-runs list returns it (#3752). */
export interface MainCiRun {
	id: number;
	headSha: string;
	status: string;
	conclusion: string | null;
	/** Attempt number if present; ties on `id` go to the higher attempt. */
	runAttempt?: number;
	/** Optional filters; when present, only main `push` runs of `ci.yml` count. */
	event?: string;
	headBranch?: string | null;
	path?: string;
	/** When the run last changed; a re-run moves it (#3929). */
	updatedAt?: string;
}

/** Each main merge's latest `ci.yml` push run: the highest id, then the highest attempt. */
function latestMainRuns(runs: readonly MainCiRun[]): Map<string, MainCiRun> {
	const latestBySha = new Map<string, MainCiRun>();
	for (const r of runs) {
		if (!r.headSha) continue;
		if (r.event !== undefined && r.event !== 'push') continue;
		if (r.headBranch !== undefined && r.headBranch !== 'main') continue;
		if (r.path !== undefined && r.path !== CI_WORKFLOW_PATH) continue;
		const prev = latestBySha.get(r.headSha);
		if (
			!prev ||
			r.id > prev.id ||
			(r.id === prev.id && (r.runAttempt ?? 1) > (prev.runAttempt ?? 1))
		) {
			latestBySha.set(r.headSha, r);
		}
	}
	return latestBySha;
}

/**
 * Main merge SHAs whose latest `ci.yml` push run completed with `success`
 * (#3752). Both `ci` and `visual` are jobs of `.github/workflows/ci.yml`, so a
 * successful run means both passed and per-commit check-run reads can be
 * skipped. Anything else (failed, cancelled, unfinished, or absent) stays out
 * and is read as before.
 */
export function greenMainShas(runs: readonly MainCiRun[]): Set<string> {
	const green = new Set<string>();
	for (const [sha, run] of latestMainRuns(runs)) {
		if (run.status === 'completed' && run.conclusion === 'success') green.add(sha);
	}
	return green;
}

/**
 * Main merge SHAs whose latest `ci.yml` push run completed, whatever its
 * result, and last changed over 3 hours ago (#3929). Every sweep since has read
 * it, and a finished run does not change; a re-run moves `updatedAt`, so it is
 * read again. A run with no readable time stays out and is read.
 */
export function settledMainShas(runs: readonly MainCiRun[], now: Date): Set<string> {
	const settled = new Set<string>();
	for (const [sha, run] of latestMainRuns(runs)) {
		const age = now.getTime() - Date.parse(run.updatedAt ?? '');
		if (run.status === 'completed' && age > SETTLED_MS) settled.add(sha);
	}
	return settled;
}

export interface RedDeps {
	repo: string;
	now(): Date;
	log(line: string): void;
	mainCommits: SweepDeps['mainCommits'];
	/** Main's `ci.yml` push runs for the window, to skip per-commit check-run reads on green (#3752) and settled (#3929) merges. */
	mainCiRuns?(since: Date): Promise<MainCiRun[]>;
	checkRuns(sha: string): Promise<CheckRun[]>;
	listOpenPrs(): Promise<OpenPr[]>;
	/** Test names a failed job's log reports; [] when it cannot be read. */
	failedTests(job: CheckRun): Promise<string[]>;
	/** Shot names a failed `visual` job's log reports; [] when it cannot be read (#2620). */
	failedShots(job: CheckRun): Promise<string[]>;
	/** Run ids already carried in a bug body or comment since then. */
	reportedRuns(since: Date): Promise<Set<number>>;
	/** Open `bug` issues carrying a red-ci marker. */
	openRedBugs(): Promise<RedBug[]>;
	/** `bug` issues closed since then, by a trusted author or the repo owner (#1655). */
	closedBugs(since: Date): Promise<ClosedBug[]>;
	fileBug(title: string, body: string): Promise<number>;
	comment(n: number, body: string): Promise<void>;
}

export type RedAction =
	{ kind: 'filed'; bug: number; runId: number } | { kind: 'commented'; bug: number; runId: number };

export const testMarker = (key: string): string =>
	`<!-- red-ci-test: ${encodeURIComponent(key)} -->`;
export const runMarker = (runId: number): string => `<!-- red-ci-run: ${runId} -->`;
export const visualRunMarker = (runId: number): string => `<!-- red-visual-run: ${runId} -->`;
const VISUAL_RUN_MARKER = /<!-- red-visual-run: (\d+) -->/g;
const TEST_MARKER = /<!-- red-ci-test: (\S+) -->/g;
export const RUN_MARKER = /<!-- red-ci-run: (\d+) -->/g;

/** The test keys a bug names. */
export function testsNamedBy(body: string): string[] {
	return [...body.matchAll(TEST_MARKER)].map((m) => decodeURIComponent(m[1]!));
}

/** Actions run ids carried by markers in a body; a `visual` run is its id negated (#2620). */
export function runsNamedBy(body: string): number[] {
	return [
		...[...body.matchAll(RUN_MARKER)].map((m) => Number(m[1])),
		...[...body.matchAll(VISUAL_RUN_MARKER)].map((m) => -Number(m[1]))
	];
}

const runIdIn = (run: CheckRun): number | null => {
	const m = /\/actions\/runs\/(\d+)/.exec(run.detailsUrl ?? '');
	return m ? Number(m[1]) : null;
};

// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;]*[A-Za-z]/g;
const STAMP = /^\d{4}-\d\d-\d\dT[\d:.]+Z /;
const FAIL = /^\s*FAIL\s+(\S+\.test\.[cm]?[jt]sx?)(?:\s+>\s+(.+?))?(?:\s+\d+ms)?\s*$/;

/** The shot names in a `visual` job log's `FAIL <shot>: ...` lines, first-seen order (#2620). */
export function failedShotsIn(log: string): string[] {
	const seen = new Set<string>();
	for (const raw of log.replace(ANSI, '').split(/\r?\n/)) {
		const line = raw.replace(STAMP, '');
		const m = /^FAIL ([\w.-]+):/.exec(line);
		if (m) seen.add(m[1]!);
		// The `visual shadows` job (tools/shot/shadows.ts) names its moments in other words.
		const uncast = /^uncast: .*\) in (.+)$/.exec(line);
		if (uncast) for (const moment of uncast[1]!.split(', ')) seen.add(moment.trim());
		const loading = /^([\w.-]+): .* still loading after /.exec(line);
		if (loading) seen.add(loading[1]!);
		const capture = /^Error: shadows ([\w.-]+): the capture failed/.exec(line);
		if (capture) seen.add(capture[1]!);
	}
	return [...seen];
}

/** Vitest's `FAIL file > suite > test` headers in a job log, in first-seen order. */
export function failedTestsIn(log: string): string[] {
	const seen = new Set<string>();
	for (const raw of log.replace(ANSI, '').split(/\r?\n/)) {
		const m = FAIL.exec(raw.replace(STAMP, ''));
		if (m) seen.add(m[2] ? `${m[1]} > ${m[2]}` : m[1]!);
	}
	return [...seen];
}

/** The latest run of a check name (a re-run has a higher id). */
function latest(runs: CheckRun[], name: string): CheckRun | null {
	return runs
		.filter((r) => r.name === name)
		.reduce<CheckRun | null>((a, r) => (a === null || r.id > a.id ? r : a), null);
}

type Family = 'ci' | 'visual';
const FAMILIES: Family[] = ['ci', 'visual'];

interface RedRun {
	family: Family;
	runId: number;
	ci: CheckRun;
	keys: string[];
}

/** A head's latest red `ci` and every test behind it, sorted (#1678). */
export interface FailingRun {
	family: Family;
	runId: number;
	ci: CheckRun;
	keys: string[];
}

/**
 * A red `ci` (conclusion `failure`) and all the tests behind it, from a head's
 * check runs; null for anything else. A failed part with no test names in its
 * log is keyed by its job name.
 */
export async function failingRun(
	runs: CheckRun[],
	failedTests: (job: CheckRun) => Promise<string[]>,
	log: (line: string) => void,
	family: Family = 'ci'
): Promise<FailingRun | null> {
	const ci = latest(runs, family);
	if (!ci || ci.status !== 'completed' || ci.conclusion !== 'failure') return null;
	const runId = runIdIn(ci) ?? ci.id;
	// Only this family's parts: the `visual` shards share the run but are their own check.
	const jobs = runs.filter(
		(r) =>
			r.name.startsWith(`${family} `) &&
			r.status === 'completed' &&
			r.conclusion === 'failure' &&
			(runIdIn(r) ?? runId) === runId
	);
	// `ci` is `failure` too when a part was cancelled (#1443): no failed part, no report.
	if (jobs.length === 0) return null;
	const keys = new Set<string>();
	for (const job of jobs) {
		let names: string[] = [];
		try {
			names = await failedTests(job);
		} catch (e) {
			log(`red ci ${runId}: no log for ${job.name}, ${(e as Error).message}`);
		}
		if (names.length === 0) keys.add(`job: ${job.name}`);
		for (const n of names) keys.add(family === 'visual' ? `${job.name} > ${n}` : n);
	}
	return { family, runId, ci, keys: [...keys].sort() };
}

/**
 * The open red-ci bug a head waits on (#1678): every failing test key is one
 * an open red-ci bug names by marker, so the head fails only what main fails.
 * Null when any failure is not named, or there are none. A job-name key counts
 * here, by marker only: a red main that breaks the build breaks every PR's.
 */
export function redBugFor(keys: string[], bugs: RedBug[]): number | null {
	if (keys.length === 0) return null;
	let first: number | null = null;
	for (const key of keys) {
		const bug = bugs.find((b) => testsNamedBy(b.body).includes(key));
		if (!bug) return null;
		first ??= bug.number;
	}
	return first;
}

/**
 * `read`, asked once per commit: `ci` and `visual` are judged from one answer
 * (#2975). A read that failed is not kept, so the next asker tries again. Make
 * one per red-ci pass and never share it: a merge is decided on fresh reads.
 */
function oncePerCommit(read: RedDeps['checkRuns']): RedDeps['checkRuns'] {
	const answers = new Map<string, CheckRun[]>();
	return async (sha) => {
		const known = answers.get(sha);
		if (known) return known;
		const runs = await read(sha);
		answers.set(sha, runs);
		return runs;
	};
}

/** A red `ci` (conclusion `failure`) and the tests behind it; null for anything else. */
async function redRun(deps: RedDeps, sha: string, family: Family): Promise<RedRun | null> {
	const run = await failingRun(
		await deps.checkRuns(sha),
		(job) => (family === 'visual' ? deps.failedShots(job) : deps.failedTests(job)),
		deps.log,
		family
	);
	return run && { ...run, keys: run.keys.slice(0, MAX_TESTS) };
}

const runUrl = (repo: string, runId: number) => `https://github.com/${repo}/actions/runs/${runId}`;
/** What the sweep remembers a run by: a `visual` run shares `ci`'s number, so it is negated. */
const reportKey = (run: { family: Family; runId: number }): number =>
	run.family === 'visual' ? -run.runId : run.runId;
const marker = (run: { family: Family; runId: number }): string =>
	run.family === 'visual' ? visualRunMarker(run.runId) : runMarker(run.runId);
const SIGN = '---\n_Merge sweep (#1536)_';

function bugBody(deps: RedDeps, sha: string, run: RedRun, keys: string[]): string {
	return [
		`\`${run.family}\` went red on a push to \`main\`.`,
		'',
		`- Merge: [\`${sha.slice(0, 7)}\`](https://github.com/${deps.repo}/commit/${sha})`,
		`- Run: ${runUrl(deps.repo, run.runId)}`,
		'- Failing:',
		...keys.map((k) => `  - ${code(k)}`),
		'',
		'Later red runs of the same test, on main or on a PR, are commented here with their run id.',
		'',
		marker(run),
		...keys.map(testMarker),
		'',
		SIGN
	].join('\n');
}

function commentBody(deps: RedDeps, run: RedRun, keys: string[], where: string): string {
	return [
		`Red again: ${where}, run ${runUrl(deps.repo, run.runId)}.`,
		'',
		...keys.map((k) => `- ${code(k)}`),
		'',
		marker(run),
		'',
		SIGN
	].join('\n');
}

/**
 * Reports each unreported red `ci` run: on main's merges from the last day, a
 * new bug or a comment on a known one; on an open PR, a comment on a known one.
 */
export async function runRedCi(sweepDeps: RedDeps): Promise<RedAction[]> {
	const deps: RedDeps = {
		...sweepDeps,
		checkRuns: oncePerCommit((sha) => sweepDeps.checkRuns(sha))
	};
	const now = deps.now();
	const since = new Date(now.getTime() - DAY_MS);
	const reported = new Set(await deps.reportedRuns(since));
	const bugs = [...(await deps.openRedBugs())];
	const closed = await deps.closedBugs(since);
	const actions: RedAction[] = [];

	/** The closed bug that fixed `key` after a merge that landed at `landed`, if any (#1655). */
	const fixedAfter = (key: string, landed: string) =>
		closed.find((b) => Date.parse(b.closedAt) >= Date.parse(landed) && namesTest(b.body, key));

	const known = (key: string) => bugs.find((b) => testsNamedBy(b.body).includes(key));
	/** Comments on the known bugs; null (and nothing sent) when new tests must wait for the next sweep. */
	const commentKnown = async (
		run: RedRun,
		where: string,
		holdIfNew = false
	): Promise<string[] | null> => {
		const byBug = new Map<number, string[]>();
		const rest: string[] = [];
		for (const key of run.keys) {
			const bug = known(key);
			if (bug) byBug.set(bug.number, [...(byBug.get(bug.number) ?? []), key]);
			else rest.push(key);
		}
		if (holdIfNew && rest.length > 0) return null;
		for (const [n, keys] of byBug) {
			await deps.comment(n, commentBody(deps, run, keys, where));
			actions.push({ kind: 'commented', bug: n, runId: run.runId });
			deps.log(`red ci ${run.runId}: commented on #${n} (${where})`);
		}
		if (byBug.size > 0) reported.add(reportKey(run));
		return rest;
	};

	// Main, oldest merge first, so the first failure files the bug.
	const main = await deps.mainCommits(since);
	const chain = firstParentChain(main.headSha, main.commits);
	let skip = new Set<string>();
	if (chain.length > 0 && deps.mainCiRuns) {
		try {
			const runs = await deps.mainCiRuns(since);
			skip = new Set([...greenMainShas(runs), ...settledMainShas(runs, now)]);
		} catch (e) {
			deps.log(
				`red ci: could not list main ci.yml runs (${(e as Error).message}); reading each commit`
			);
		}
	}
	let filed = 0;
	for (const family of FAMILIES)
		for (const c of chain) {
			if (skip.has(c.sha)) continue;
			try {
				const red = await redRun(deps, c.sha, family);
				if (!red || reported.has(reportKey(red))) continue;
				const keys = red.keys.filter((k) => {
					const fix = fixedAfter(k, c.date);
					if (fix) deps.log(`red ci ${red.runId}: ${k} already fixed by #${fix.number}`);
					return !fix;
				});
				if (keys.length === 0) continue;
				const run = { ...red, keys };
				const fresh = await commentKnown(
					run,
					`main at \`${c.sha.slice(0, 7)}\``,
					filed >= MAX_FILINGS
				);
				if (fresh === null) {
					deps.log(`red ci ${run.runId}: left for the next sweep (${MAX_FILINGS} filed this run)`);
					continue;
				}
				if (fresh.length === 0) continue;
				filed++;
				const n = await deps.fileBug(
					`Red ${family} on main: ${fresh[0]}${fresh.length > 1 ? ` (+${fresh.length - 1})` : ''} at ${c.sha.slice(0, 7)}`,
					bugBody(deps, c.sha, run, fresh)
				);
				bugs.push({ number: n, body: bugBody(deps, c.sha, run, fresh) });
				reported.add(reportKey(run));
				actions.push({ kind: 'filed', bug: n, runId: run.runId });
				deps.log(`red ci ${run.runId}: filed #${n}`);
			} catch (e) {
				deps.log(`red ci at ${c.sha.slice(0, 7)} failed, ${(e as Error).message}`);
			}
		}

	// Open PRs: only a test a bug already names.
	for (const pr of await deps.listOpenPrs())
		for (const family of FAMILIES) {
			try {
				const found = await redRun(deps, pr.headSha, family);
				if (!found || reported.has(reportKey(found))) continue;
				// A job-name key matches any unrelated failure of that job: never on a PR.
				const keys = found.keys.filter((k) => !k.startsWith('job: '));
				if (keys.length === 0) continue;
				const run = { ...found, keys };
				await commentKnown(run, `PR #${pr.number} at \`${pr.headSha.slice(0, 7)}\``);
			} catch (e) {
				deps.log(`red ci on #${pr.number} failed, ${(e as Error).message}`);
			}
		}
	return actions;
}

// --- GitHub REST -------------------------------------------------------------

/** The reads and writes of RedDeps; `dryRun` logs the writes instead of making them. */
export function redDeps(
	base: Pick<SweepDeps, 'repo' | 'now' | 'log' | 'mainCommits' | 'checkRuns' | 'listOpenPrs'>,
	token: string,
	dryRun = false,
	send: Send = plainFetch
): RedDeps {
	async function call(
		path: string,
		init: { method?: string; body?: unknown } = {}
	): Promise<Response> {
		return send(`https://api.github.com/repos/${base.repo}${path}`, {
			method: init.method ?? 'GET',
			headers: {
				Accept: 'application/vnd.github+json',
				Authorization: `Bearer ${token}`,
				'X-GitHub-Api-Version': '2022-11-28',
				'User-Agent': 'robotech-merge-sweep',
				...(init.body ? { 'Content-Type': 'application/json' } : {})
			},
			...(init.body ? { body: JSON.stringify(init.body) } : {})
		});
	}
	async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
		const res = await call(path, init);
		if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path}: ${res.status}`);
		return (await res.json()) as T;
	}
	type Issue = {
		number: number;
		body?: string | null;
		pull_request?: unknown;
		user?: { login: string } | null;
	};

	async function openRedBugs(): Promise<RedBug[]> {
		const out: RedBug[] = [];
		for (let page = 1; page <= 5; page++) {
			const rows = await api<Issue[]>(`/issues?labels=bug&state=open&per_page=100&page=${page}`);
			for (const r of rows) {
				if (r.pull_request || !isTrustedAuthor(r.user?.login ?? null)) continue;
				if (testsNamedBy(r.body ?? '').length > 0)
					out.push({ number: r.number, body: r.body ?? '' });
			}
			if (rows.length < 100) break;
		}
		return out;
	}

	const owner = base.repo.split('/')[0]!;
	async function closedBugs(since: Date): Promise<ClosedBug[]> {
		const out: ClosedBug[] = [];
		for (let page = 1; page <= 10; page++) {
			const rows = await api<(Issue & { closed_at?: string | null })[]>(
				`/issues?labels=bug&state=closed&since=${since.toISOString()}&per_page=100&page=${page}`
			);
			for (const r of rows) {
				const login = r.user?.login ?? null;
				if (r.pull_request || !r.closed_at) continue;
				if (!isTrustedAuthor(login) && login !== owner) continue;
				out.push({ number: r.number, body: r.body ?? '', closedAt: r.closed_at });
			}
			if (rows.length < 100) break;
		}
		return out;
	}

	return {
		repo: base.repo,
		now: base.now,
		log: base.log,
		mainCommits: base.mainCommits,
		async mainCiRuns(since) {
			type RawRun = {
				id: number;
				head_sha?: string | null;
				status?: string | null;
				conclusion?: string | null;
				run_attempt?: number | null;
				event?: string | null;
				head_branch?: string | null;
				path?: string | null;
				updated_at?: string | null;
			};
			const created = encodeURIComponent(`>=${since.toISOString()}`);
			const out: MainCiRun[] = [];
			for (let page = 1; page <= 10; page++) {
				const body = await api<{ workflow_runs?: RawRun[] }>(
					`/actions/workflows/ci.yml/runs?branch=main&event=push&created=${created}&per_page=100&page=${page}`
				);
				const rows = body.workflow_runs ?? [];
				for (const r of rows) {
					out.push({
						id: r.id,
						headSha: r.head_sha ?? '',
						status: r.status ?? '',
						conclusion: r.conclusion ?? null,
						...(typeof r.run_attempt === 'number' ? { runAttempt: r.run_attempt } : {}),
						...(r.event != null ? { event: r.event } : {}),
						...(r.head_branch !== undefined ? { headBranch: r.head_branch } : {}),
						...(r.path != null ? { path: r.path } : {}),
						...(r.updated_at != null ? { updatedAt: r.updated_at } : {})
					});
				}
				if (rows.length < 100) break;
			}
			return out;
		},
		checkRuns: base.checkRuns,
		listOpenPrs: base.listOpenPrs,
		async failedTests(job) {
			// Needs `actions: read`; the redirect goes to a signed blob URL.
			const res = await call(`/actions/jobs/${job.id}/logs`);
			if (!res.ok) throw new Error(`job log ${res.status}`);
			return failedTestsIn(await res.text());
		},
		async failedShots(job) {
			const res = await call(`/actions/jobs/${job.id}/logs`);
			if (!res.ok) throw new Error(`job log ${res.status}`);
			return failedShotsIn(await res.text());
		},
		async reportedRuns(since) {
			const out = new Set<number>();
			type Row = { user: { login: string } | null; body?: string | null };
			const rowsOf = (rows: Row[]): Authored[] =>
				rows.map((r) => ({ login: r.user?.login ?? null, body: r.body ?? '' }));
			for (let page = 1; page <= 30; page++) {
				const rows = await api<Row[]>(
					`/issues?labels=bug&state=all&since=${since.toISOString()}&per_page=100&page=${page}`
				);
				for (const id of trustedRunIds(rowsOf(rows))) out.add(id);
				if (rows.length < 100) break;
			}
			for (let page = 1; page <= 30; page++) {
				const rows = await api<Row[]>(
					`/issues/comments?since=${since.toISOString()}&per_page=100&page=${page}`
				);
				for (const id of trustedRunIds(rowsOf(rows))) out.add(id);
				if (rows.length < 100) break;
			}
			// A PR run's comment lives on an open bug and must stay known past the window.
			for (const bug of await openRedBugs()) {
				for (let page = 1; page <= 30; page++) {
					const rows = await api<Row[]>(`/issues/${bug.number}/comments?per_page=100&page=${page}`);
					for (const id of trustedRunIds(rowsOf(rows))) out.add(id);
					if (rows.length < 100) break;
				}
			}
			return out;
		},
		openRedBugs,
		closedBugs,
		async fileBug(title, body) {
			if (dryRun) {
				base.log(`[dry-run] would file bug: ${title}\n${body}`);
				return 0;
			}
			const r = await api<{ number: number }>('/issues', {
				method: 'POST',
				body: { title, body, labels: ['bug', 'high'] }
			});
			return r.number;
		},
		async comment(n, body) {
			if (dryRun) {
				base.log(`[dry-run] would comment on #${n}:\n${body}`);
				return;
			}
			await api(`/issues/${n}/comments`, { method: 'POST', body: { body } });
		}
	};
}
