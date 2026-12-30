// Merge batches (#1776, David: "Test finished changes together"). The pure half
// of batching: which ready PRs go in the next batch, how a batch's state rides
// in its PR body, how its checks read, and the culprit note. merge-sweep.ts
// does the GitHub side (runBatchPass).
//
// How a batch runs, with no workflow change:
//
//   1. Two or more PRs are ready (what the one-at-a-time sweep would merge:
//      clean, `ci` and `visual` green, review and shot gates passed, not
//      draft, `held` or `stuck`), main is not red and the deploy cap allows.
//      The sweep makes branch `batch/<main sha7>-<n>-<n>…` at main's head and
//      merges each PR's head into it server-side (POST /merges), in queue
//      order, up to BATCH_CAP. A PR that conflicts in the combination (409)
//      drops out and waits for the next round, and the next ready game PR
//      takes its place (#3888; merge-sweep.ts header, 8).
//   2. It opens a PR from that branch with the Robotech Runner app token, so
//      the ordinary `pull_request` CI runs `ci` and `visual` on it, and that
//      CI's completion fires the sweep again (workflow_run). While a batch is
//      open the sweep merges nothing else, so main cannot move under it.
//   3. Green: the sweep merges each member PR, pinned to its head, in the same
//      order. Those merges rebuild the tested tree exactly (same parents, same
//      merge bases), so main is tested at its new head and the next batch does
//      not wait for main's push run. The batch PR is closed and its branch
//      deleted.
//   4. Red: the batch is closed and the next one tests the first half of it
//      (the suspects ride along in the batch body). A red batch of one names
//      that PR the culprit, with one comment on it; it stays out of batches,
//      and out of the one-at-a-time merges, until its head moves.
//
// One ready PR, no batch deps, or a batch whose CI never started: the sweep
// falls back to #1678's one-at-a-time rule.
//
// Plain Node 26 (merge-sweep.ts imports it): erasable TypeScript, no imports.

/** At most this many PRs in one batch (David's start: 4). */
export const BATCH_CAP = 4;
/** Batch branches, and so batch PRs, are named `batch/…`. */
export const BATCH_PREFIX = 'batch/';
/** No CI job at all on the batch head this long after it opened: CI never started. */
export const BATCH_NO_CI_MS = 15 * 60_000;
/** A batch still running after this long is closed; CI takes 20-40 min. */
export const BATCH_TIMEOUT_MS = 120 * 60_000;

export interface BatchMember {
	number: number;
	/** The PR head merged into the batch; the merge is pinned to it. */
	sha: string;
}

/** What a batch PR carries in its body. */
export interface BatchState {
	/** Main's head the batch branch started from. */
	base: string;
	/** In merge order. */
	members: BatchMember[];
	/**
	 * PRs known to hold a culprit (#1776): the members of the last red batch,
	 * less any merged since. The next batch tests the first half of them.
	 */
	suspects: number[];
}

/** An open batch PR as the sweep reads it. */
export interface BatchPr {
	number: number;
	ref: string;
	headSha: string;
	/** ISO-8601. */
	createdAt: string;
	/** Null when the body carries no readable state. */
	state: BatchState | null;
}

const STATE_TAG = /<!-- merge-batch: (\{.*?\}) -->/;

export function isBatchRef(ref: string | undefined): boolean {
	return (ref ?? '').startsWith(BATCH_PREFIX);
}

/**
 * The branch name, from the PRs planned: a clash can drop one and a spare take
 * its place (#3888), so only the batch body (parseBatchState) says who is in.
 */
export function batchRef(base: string, members: number[]): string {
	return `${BATCH_PREFIX}${base.slice(0, 7)}-${members.join('-')}`;
}

/**
 * The next batch, in queue order: the first half of the ready suspects (so a
 * red batch bisects down to its culprit), else the first BATCH_CAP ready PRs.
 * A lone ready PR that is no suspect makes no batch: one-at-a-time handles it.
 */
export function planBatch(ready: number[], suspects: number[], cap: number = BATCH_CAP): number[] {
	const s = ready.filter((n) => suspects.includes(n));
	if (s.length > 0) return s.slice(0, Math.min(cap, Math.ceil(s.length / 2)));
	const batch = ready.slice(0, cap);
	return batch.length >= 2 ? batch : [];
}

/**
 * The pipeline lane (#1970, Keel H3-pipeline-lane; David on #1883: "I don't
 * want Keel's fixes to be stuck in the very queue it's trying to fix"). A PR
 * is pipeline-only when every file it changes is under these folders.
 */
export const PIPELINE_DIRS = ['tools/autonomy/', 'tools/ci/', 'docs/direction/', '.claude/agents/'];

/** Every changed file under PIPELINE_DIRS; an empty list is not. */
export function isPipelineOnly(files: readonly string[]): boolean {
	return files.length > 0 && files.every((f) => PIPELINE_DIRS.some((d) => f.startsWith(d)));
}

/**
 * The next step for the ready PRs, in queue order (#1970): the lowest-numbered
 * pipeline-only PR goes first and alone; else the next batch of the rest
 * (planBatch). A pipeline-only PR never shares a batch with game PRs.
 */
export function planLane(
	ready: { number: number; pipeline: boolean }[],
	suspects: number[],
	cap: number = BATCH_CAP
): { pipeline: number } | { batch: number[] } {
	const pipe = ready.filter((r) => r.pipeline).map((r) => r.number);
	if (pipe.length > 0) return { pipeline: Math.min(...pipe) };
	return {
		batch: planBatch(
			ready.map((r) => r.number),
			suspects,
			cap
		)
	};
}

/** The suspects after a batch: a red one's members, a green one's carried less what merged. */
export function nextSuspects(state: BatchState, red: boolean): number[] {
	const members = state.members.map((m) => m.number);
	if (!red) return state.suspects.filter((n) => !members.includes(n));
	// A red batch of one is the culprit: named, and the rest start afresh.
	return members.length === 1 ? [] : members;
}

export function batchTitle(state: BatchState): string {
	const list = state.members.map((m) => `#${m.number}`).join(', ');
	return `Merge batch: ${list} on main ${state.base.slice(0, 7)}`;
}

/** A batch member's own TDD gate lines (#1912), by PR number. */
export type MemberTdd = Record<number, string[]>;

/** The gate's own words (tools/ci/tdd-gate.ts), at a line start. */
const TDD_LINE = /^\s*((?:No new behaviou?r|Late test):\s*\S.*)$/i;
const TDD_OPEN = '<!-- batch-tdd -->';
const TDD_CLOSE = '<!-- /batch-tdd -->';
const TDD_MEMBER = /^- #(\d+) tdd: (.+)$/;

/** The PR body's TDD gate lines (#1557): `No new behaviour:` and `Late test:`. */
export function tddLines(body: string): string[] {
	return body
		.split(/\r?\n/)
		.map((l) => TDD_LINE.exec(l)?.[1]?.trim() ?? '')
		.filter(Boolean);
}

/**
 * Each member's TDD gate lines as the batch body carries them (#1912): the
 * lines between the batch-tdd markers, `- #<n> tdd: <line>`.
 */
export function parseMemberTdd(body: string): MemberTdd {
	const lines = body.split(/\r?\n/);
	const open = lines.indexOf(TDD_OPEN);
	const close = lines.indexOf(TDD_CLOSE, open + 1);
	const out: MemberTdd = {};
	if (open < 0 || close < 0) return out;
	for (const l of lines.slice(open + 1, close)) {
		const m = TDD_MEMBER.exec(l);
		if (m) (out[Number(m[1])] ??= []).push(m[2]!);
	}
	return out;
}

/**
 * The body's member TDD section: each member's own lines, prefixed so no line
 * starts with the gate's words (the gate checks each member alone, #1912).
 */
function tddSection(state: BatchState, tdd: MemberTdd): string[] {
	const rows = state.members.flatMap((m) =>
		(tdd[m.number] ?? []).map((l) => `- #${m.number} tdd: ${l}`)
	);
	if (!rows.length) return [];
	return [
		'',
		"Each PR's own TDD gate lines (#1912); the gate checks each PR on its own commits with only its lines:",
		TDD_OPEN,
		...rows,
		TDD_CLOSE
	];
}

export function batchBody(state: BatchState, tdd: MemberTdd = {}): string {
	return [
		`<!-- merge-batch: ${JSON.stringify(state)} -->`,
		`The merge sweep (#1776) tests these PRs together on main \`${state.base.slice(0, 7)}\`, merged in this order:`,
		'',
		...state.members.map((m) => `- #${m.number} at \`${m.sha.slice(0, 7)}\``),
		'',
		'**Do not merge this PR.** When `ci` and `visual` pass here, the sweep merges each PR above, ' +
			'pinned to that head, and closes this one. Red: it tests them in halves and names the culprit on its PR.',
		...(state.suspects.length
			? ['', `Bisecting a red batch; suspects: ${state.suspects.map((n) => `#${n}`).join(', ')}.`]
			: []),
		...tddSection(state, tdd),
		'',
		'---',
		'_Merge sweep (#1776)_'
	].join('\n');
}

/** The state a batch body carries; null when absent or malformed. */
export function parseBatchState(body: string): BatchState | null {
	const m = STATE_TAG.exec(body);
	if (!m) return null;
	try {
		const raw = JSON.parse(m[1]!) as Partial<BatchState>;
		const members = Array.isArray(raw.members) ? raw.members : [];
		if (typeof raw.base !== 'string' || members.length === 0) return null;
		const ok = members.every((x) => Number.isInteger(x?.number) && typeof x?.sha === 'string');
		if (!ok) return null;
		const suspects = Array.isArray(raw.suspects)
			? raw.suspects.filter((n) => Number.isInteger(n))
			: [];
		return {
			base: raw.base,
			members: members.map((x) => ({ number: x.number, sha: x.sha })),
			suspects
		};
	} catch {
		return null;
	}
}

interface Run {
	id: number;
	name: string;
	status: string;
	conclusion: string | null;
	detailsUrl?: string | null;
	completedAt?: string | null;
}

/**
 * A run as it really stands (#1973). GitHub can leave a check run `in_progress`
 * while it already carries a `conclusion` and a `completed_at` (PR #1615's
 * `visual` waited 48 h on one): such a run has finished, so it reads
 * `completed`. A run without both still reads by its `status`, so a check
 * that is genuinely running stays running. The gates are unchanged: it still
 * has to have concluded `success` to count green.
 */
export function settledRun<R extends Run>(run: R): R {
	if (run.status === 'completed' || run.conclusion == null || !run.completedAt) return run;
	return { ...run, status: 'completed' };
}

export type BatchOutcome =
	| { kind: 'green' }
	| { kind: 'pending'; reason: string; noCi: boolean }
	/** `cancelled` only: nothing learned, the batch is rebuilt. */
	| { kind: 'cancelled' }
	| { kind: 'red'; failed: string[]; url?: string };

/** How the batch head's `ci` and `visual` read, each by its latest run. */
export function batchOutcome(runs: Run[], checks: readonly string[]): BatchOutcome {
	const latest = (name: string) => {
		const r = runs
			.filter((r) => r.name === name)
			.reduce<Run | null>((a, r) => (a === null || r.id > a.id ? r : a), null);
		return r && settledRun(r);
	};
	const failed: string[] = [];
	let url: string | undefined;
	let cancelled = false;
	const waiting: string[] = [];
	for (const name of checks) {
		const r = latest(name);
		if (!r) waiting.push(`no ${name} check`);
		else if (r.status !== 'completed') waiting.push(`${name} ${r.status}`);
		else if (r.conclusion === 'cancelled') cancelled = true;
		else if (!['success', 'skipped', 'neutral'].includes(r.conclusion ?? '')) {
			failed.push(name);
			url ??= r.detailsUrl ?? undefined;
		}
	}
	if (failed.length) return { kind: 'red', failed, ...(url ? { url } : {}) };
	if (waiting.length) {
		// `ci` itself only appears once every `ci <part>` job is done (#1116), so
		// any part, even queued, means CI started (#2833).
		const started = runs.some((r) =>
			checks.some((c) => r.name === c || r.name.startsWith(`${c} `))
		);
		return { kind: 'pending', reason: waiting.join(', '), noCi: !started };
	}
	if (cancelled) return { kind: 'cancelled' };
	// skipped/neutral alone are not green.
	const allSuccess = checks.every((name) => latest(name)?.conclusion === 'success');
	return allSuccess ? { kind: 'green' } : { kind: 'red', failed: [...checks] };
}

const CULPRIT_TAG = /<!-- batch-culprit: ([0-9A-Za-z]{4,40}) -->/g;

/** The head SHAs named culprit in these comments. */
export function culpritShas(comments: { body: string }[]): string[] {
	return comments.flatMap((c) => [...c.body.matchAll(CULPRIT_TAG)].map((m) => m[1]!));
}

/** Whether `headSha` was named culprit (a short SHA in the tag names the head it abbreviates). */
export function isCulprit(headSha: string, shas: string[]): boolean {
	return shas.some((s) => headSha.startsWith(s));
}

export function culpritComment(input: {
	pr: BatchMember;
	base: string;
	batchPr: number;
	failed: string[];
	url?: string;
}): string {
	const checks = input.failed.map((c) => `\`${c}\``).join(' and ');
	const run = input.url ? ` ([run](${input.url}))` : '';
	return [
		`<!-- batch-culprit: ${input.pr.sha} -->`,
		`Merge batch culprit: this PR at \`${input.pr.sha.slice(0, 7)}\`, merged onto main \`${input.base.slice(0, 7)}\`, ` +
			`turns ${checks} red in batch #${input.batchPr}${run}, though its own checks were green.`,
		'',
		'The merge sweep keeps it out of batches and merges until its head moves: merge `main` into it ' +
			'(`npm run pr:refresh -- <this PR>`) and its own CI shows the failure. The other PRs merge without it.',
		'',
		'---',
		'_Merge sweep (#1776)_'
	].join('\n');
}
