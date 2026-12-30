// The review gate (#1424, David 2026-12-14, option B; #2154, David 2026-12-19):
// an independent reviewer on Opus or an equivalent frontier model reads the PRs
// that carry the most risk before the merge sweep takes them.
//
// Which PRs: every PR whose "Built by: <model> (<tier> tier)" line names a
// tier other than Opus or an equivalent frontier model, every agent PR
// (`issue-*`, `claude/*`) with no such line, and every PR, from any model,
// whose diff touches `src/core/`.
//
// The record is a commit status named `review` on the PR's head commit, set
// by the reviewer (tools/autonomy/review-brief.md): `success` passes,
// `failure` (or `error`) is changes requested, `pending` is a review under
// way. A status belongs to one commit, so a new push needs a new review
// (a clean main refresh carries the Pass: see planCarry below, #2438). Only
// statuses from David's account (a cloud reviewer posts as `baldie`, #1064)
// or the Robotech Runner app count. Why a status and not a native review:
// GitHub will not let `baldie` approve a PR `baldie` opened, and every cloud
// session's PR shows as `baldie`.
//
// Pure, plain Node 26 (erasable TypeScript, no imports): the merge sweep runs
// it from a sparse checkout, and dispatch reads it too.

/** The commit status context the reviewer sets. */
export const REVIEW_CONTEXT = 'review';

/** Who may set it: David's account (cloud sessions, #1064) and the app. */
export const REVIEW_SETTERS: readonly string[] = ['baldie', 'robotech-runner[bot]'];

/**
 * How long a `pending` review holds its PR as in flight in dispatch: a
 * reviewer that died leaves its PR back under Next after this.
 */
export const REVIEW_LEASE_MS = 2 * 60 * 60_000;

export interface ReviewStatus {
	id: number;
	/** The commit the status is on. */
	sha: string;
	context: string;
	/** `success`, `failure`, `error` or `pending`. */
	state: string;
	/** Login of whoever set it; null when GitHub did not say. */
	creator: string | null;
	createdAt?: string;
	description?: string | null;
	targetUrl?: string | null;
}

export type ReviewState = 'passed' | 'changes' | 'pending' | 'none';

export interface BuiltBy {
	model: string;
	/** `Opus`, `Sonnet`, `Haiku`, …; null when the line names no tier. */
	tier: string | null;
}

const BUILT_BY = /^[ \t>*_-]*Built by:?[*_]*[ \t]*(.+?)[ \t]*$/gim;
const TIER = /^(.*?)\s*\(\s*([A-Za-z0-9.-]+)\s+tier\s*\)[*_.]*$/i;

/**
 * Every "Built by" line in a PR body, outside fenced code blocks and inline
 * code: `Built by: Claude Sonnet 5.5 (Sonnet tier)`.
 */
export function builtByLines(body: string): BuiltBy[] {
	const text = body.replace(/```[\s\S]*?(?:```|$(?![\s\S]))/g, '').replace(/`[^`\n]*`/g, '');
	const out: BuiltBy[] = [];
	for (const m of text.matchAll(BUILT_BY)) {
		const raw = m[1]!.replace(/[*_]+$/, '').trim();
		const t = TIER.exec(raw);
		out.push(t ? { model: t[1]!.trim(), tier: t[2]! } : { model: raw, tier: null });
	}
	return out;
}

const FRONTIER_TIER = /^(?:opus|frontier|neon|carbon|pro|gpt-?5|codex)$/i;
const FRONTIER_MODEL = /\b(?:opus|frontier|neon|carbon|pro|gpt-?5|codex)\b/i;
const LIGHTER_MODEL = /\b(?:sonnet|haiku|hydrogen|flash|mini|nano|lite)\b/i;

/** Opus or equivalent frontier model: the tier names one, or with no tier the model name does (and is not a lighter variant). */
function isFrontier(b: BuiltBy): boolean {
	if (b.tier !== null) return FRONTIER_TIER.test(b.tier);
	return FRONTIER_MODEL.test(b.model) && !LIGHTER_MODEL.test(b.model);
}

const AGENT_REF_PREFIXES = ['claude/', 'keel/', 'codex/', 'lark/', 'mach/'] as const;

/** An agent branch: `issue-*` (a builder) or a named agent prefix (`claude/`, `keel/`, `codex/`, `lark/`, `mach/`). */
export function isAgentRef(ref: string): boolean {
	return /^issue-\d/.test(ref) || AGENT_REF_PREFIXES.some((p) => ref.startsWith(p));
}

/** Any changed path under `src/core/` (a rename counts on either side). */
export function touchesCore(paths: string[]): boolean {
	return paths.some((p) => p.startsWith('src/core/'));
}

/**
 * Whether a PR needs a review, and why. `paths` are the PR's changed files
 * (both names of a rename).
 */
export function needsReview(input: { body: string; headRef: string; paths: string[] }): {
	needed: boolean;
	why: string[];
} {
	const why: string[] = [];
	const lines = builtByLines(input.body);
	const other = lines.filter((b) => !isFrontier(b));
	if (other.length > 0) {
		why.push(`built by ${other.map((b) => (b.tier ? `${b.tier} tier` : b.model)).join(', ')}`);
	} else if (lines.length === 0 && isAgentRef(input.headRef)) {
		why.push('no Built by line');
	}
	if (touchesCore(input.paths)) why.push('touches src/core');
	return { needed: why.length > 0, why };
}

/**
 * The review on `headSha`: the latest `review` status (highest id) on that
 * commit from a trusted setter. Statuses on other commits, other contexts or
 * from anyone else are ignored, so a review of an older head never counts.
 */
export function latestReview(statuses: ReviewStatus[], headSha: string): ReviewStatus | null {
	let best: ReviewStatus | null = null;
	for (const s of statuses) {
		if (s.sha !== headSha || s.context !== REVIEW_CONTEXT) continue;
		if (s.creator === null || !REVIEW_SETTERS.includes(s.creator)) continue;
		if (best === null || s.id > best.id) best = s;
	}
	return best;
}

export function reviewState(statuses: ReviewStatus[], headSha: string): ReviewState {
	const s = latestReview(statuses, headSha);
	if (!s) return 'none';
	if (s.state === 'success') return 'passed';
	if (s.state === 'failure' || s.state === 'error') return 'changes';
	if (s.state === 'pending') return 'pending';
	return 'none';
}

/** A `pending` review whose reviewer is presumably still at work. */
export function reviewRunning(statuses: ReviewStatus[], headSha: string, now: Date): boolean {
	const s = latestReview(statuses, headSha);
	if (!s || s.state !== 'pending') return false;
	const at = Date.parse(s.createdAt ?? '');
	return !Number.isNaN(at) && now.getTime() - at < REVIEW_LEASE_MS;
}

export interface ReviewGate {
	needed: boolean;
	why: string[];
	/** Null when the statuses could not be read: the gate then fails closed. */
	state: ReviewState | null;
}

/** Whether the gate lets the PR merge, with the reason the sweep logs. */
export function reviewAllows(gate: ReviewGate): { ok: boolean; reason: string } {
	if (!gate.needed) return { ok: true, reason: 'no review needed' };
	const why = gate.why.join('; ');
	switch (gate.state) {
		case 'passed':
			return { ok: true, reason: `review passed (${why})` };
		case 'changes':
			return { ok: false, reason: `review requested changes (${why})` };
		case 'pending':
			return { ok: false, reason: `review under way (${why})` };
		case 'none':
			return { ok: false, reason: `waiting for review (${why})` };
		default:
			return { ok: false, reason: `review status unreadable, holding (${why})` };
	}
}

// --- Carrying a Pass across a clean main refresh (#2438, #1890 A) ----------
//
// David decided on #1890 (A) that a PR keeps its review when it only took in
// main's changes. A status belongs to one commit, so the sweep's refresh merge
// would otherwise drop the Pass. The sweep (merge-sweep.ts) may copy a trusted
// Pass to a new head, naming the passed SHA, only when every one of these
// holds, and holds back on any doubt (a read that fails, a diff too big to
// compare):
//
//   - the head has no review status of its own;
//   - walking first parents back from the head, every commit until the passed
//     one is a merge the refresh made (`Merge main (<sha7>) into <ref>
//     (pr:refresh, #1189)` or `Merge origin/main into …`), with exactly two
//     parents, its second parent on main (and the one its message names), and
//     no "Resolved without a builder" note (a baseline or append-only file
//     taken from one side is a resolution);
//   - the nearest trusted review status on that walk is a Pass (a Changes
//     requested or pending one stops it), at most CARRY_MAX_MERGES back;
//   - the PR's own diff against main (`main...<sha>`) is the same at both
//     heads, and not empty: the same files and statuses, and the same patches
//     (changed and context lines; only the hunks' line numbers may move, as
//     with `git patch-id`). A file with no patch (a binary such as a baseline
//     PNG, or one too large to show) must have the same blob at both heads.
//     In Taste.md, CutList.md and CREDITS.md alone (OWN_LINES_ONLY), only the
//     changed lines are compared, in order (#3857): every PR adds its entry at
//     the same spot, so another PR's entry landing beside it changed the
//     context lines and cost a second full review of the same work (#3742,
//     #3751). CREDITS.md joined them, and changed lines that are empty or only
//     spaces stopped counting there, in #3880: every new sound or model adds a
//     credits row, and a clean merge can drop the empty line after an entry
//     (#3751, #3806). All three are written records, not game code. Context
//     and empty lines still count in every other file.
//
// A re-accepted baseline or any new edit is a commit that is not such a merge,
// and a hand-resolved conflict is either a merge without the refresh's message
// or a merge that changed the PR's diff. CI on the new head is still required:
// the sweep reads the review gate only for a PR whose `ci` and `visual` are
// green on that head.

/** How many refresh merges a Pass may be carried across in one walk. */
export const CARRY_MAX_MERGES = 6;

/** The first line of a merge the refresh (refresh-merge.ts) commits. */
const REFRESH_MERGE =
	/^Merge (?:main \(([0-9a-f]{7,40})\)|origin\/main) into [\w./-]+ \(pr:refresh, #1189\)$/;
/** The note the refresh adds when it resolved a file without a builder. */
const RESOLVED_NOTE = /^Resolved without a builder:/m;

export interface CarryCommit {
	sha: string;
	parents: string[];
	message: string;
}

/**
 * Why `c` is not a clean main-only refresh merge, or null when it is.
 * `secondParentInMain` says whether its second parent is on main.
 */
export function notCleanRefresh(c: CarryCommit, secondParentInMain: boolean): string | null {
	if (c.parents.length < 2) return 'a commit, not a merge';
	if (c.parents.length > 2) return 'an octopus merge';
	const first = c.message.split('\n', 1)[0]!.trim();
	const m = REFRESH_MERGE.exec(first);
	if (!m) return 'a merge the refresh did not make';
	if (m[1] && !c.parents[1]!.toLowerCase().startsWith(m[1].toLowerCase())) {
		return `its message names main ${m[1]}, not its parent ${c.parents[1]!.slice(0, 7)}`;
	}
	if (RESOLVED_NOTE.test(c.message)) return 'a merge with files resolved without a builder';
	if (!secondParentInMain) return 'a merge of something not on main';
	return null;
}

export interface PrDiffFile {
	filename: string;
	previousFilename?: string | null;
	status: string;
	/** The file's blob at the head; null when GitHub did not say. */
	blobSha: string | null;
	/** Absent for binaries and patches too large to show. */
	patch?: string | null;
}

export interface PrDiff {
	files: PrDiffFile[];
	/** False when GitHub cut the file list short (300 files). */
	complete: boolean;
}

/**
 * The files compared by the PR's own lines, context and empty lines ignored
 * (#3857, #3880). Named here on purpose, not `APPEND_ONLY` (refresh.ts): that
 * list also holds `src/core/experiments.ts`, which is code.
 */
const OWN_LINES_ONLY: readonly string[] = ['Taste.md', 'CutList.md', 'CREDITS.md'];

/** Why the PR's own diff differs between two heads, or null when it is the same. */
export function prDiffChange(before: PrDiff, after: PrDiff): string | null {
	if (!before.complete || !after.complete) return 'a diff too large to compare';
	if (before.files.length === 0 || after.files.length === 0) return 'an empty diff';
	const key = (f: PrDiffFile) => f.filename;
	const a = [...before.files].sort((x, y) => key(x).localeCompare(key(y)));
	const b = [...after.files].sort((x, y) => key(x).localeCompare(key(y)));
	if (a.length !== b.length) return `${a.length} changed files became ${b.length}`;
	for (let i = 0; i < a.length; i++) {
		const x = a[i]!;
		const y = b[i]!;
		if (x.filename !== y.filename) return `changed files differ (${x.filename}, ${y.filename})`;
		if ((x.previousFilename ?? null) !== (y.previousFilename ?? null) || x.status !== y.status) {
			return `${x.filename} changed differently`;
		}
		const px = x.patch ?? null;
		const py = y.patch ?? null;
		if (px !== null && py !== null) {
			const compared = OWN_LINES_ONLY.includes(x.filename) ? ownLines : hunks;
			if (compared(px) !== compared(py)) return `${x.filename} has a different patch`;
			continue;
		}
		if (px !== null || py !== null) return `${x.filename} has a patch at only one head`;
		// No patch (a binary, or too large to show): the file itself must match.
		if (x.blobSha === null || y.blobSha === null) return `${x.filename} has no blob to compare`;
		if (x.blobSha !== y.blobSha) return `${x.filename} differs`;
	}
	return null;
}

/**
 * A patch without its hunks' line numbers, as `git patch-id` sees it: the
 * same changed and context lines, moved by main's edits elsewhere in the file.
 */
export function hunks(patch: string): string {
	return patch.replace(/^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/gm, '@@ @@');
}

/**
 * A patch's added and removed lines, in order, each with its "No newline at
 * end of file" marker if it has one. Lines that are empty or only spaces are
 * left out, marker included (#3880).
 */
function ownLines(patch: string): string {
	const own = (line: string | undefined) => line !== undefined && /^[+-] *[^ ]/.test(line);
	return patch
		.split('\n')
		.filter((line, i, all) => own(line) || (line.startsWith('\\') && own(all[i - 1])))
		.join('\n');
}

/** The reads a carry needs, all against one main head. */
export interface CarryDeps {
	commit(sha: string): Promise<CarryCommit>;
	reviewStatuses(sha: string): Promise<ReviewStatus[]>;
	/** Whether `sha` is main's head or one of its ancestors. */
	inMain(sha: string): Promise<boolean>;
	/** The PR's own diff at `sha`: from its merge base with main to `sha`. */
	prDiff(sha: string): Promise<PrDiff>;
}

export type CarryPlan =
	| { carry: false; reason: string }
	| {
			carry: true;
			/** The passed head the Pass is carried from. */
			from: string;
			source: ReviewStatus;
			/** The refresh merges it is carried across, newest first. */
			merges: string[];
			description: string;
	  };

/**
 * Whether the trusted Pass on an earlier head carries to `headSha`. Never
 * throws: a read that fails is a refusal, so the PR waits for a fresh review.
 */
export async function planCarry(deps: CarryDeps, headSha: string): Promise<CarryPlan> {
	const no = (reason: string): CarryPlan => ({ carry: false, reason });
	try {
		const own = latestReview(await deps.reviewStatuses(headSha), headSha);
		if (own) return no(`the head has its own review (${own.state})`);
		const merges: string[] = [];
		let sha = headSha;
		for (let i = 0; i < CARRY_MAX_MERGES; i++) {
			const c = await deps.commit(sha);
			const onMain = c.parents.length === 2 ? await deps.inMain(c.parents[1]!) : false;
			const why = notCleanRefresh(c, onMain);
			if (why) return no(`${sha.slice(0, 7)} is ${why}`);
			merges.push(sha);
			const prev = c.parents[0]!;
			const review = latestReview(await deps.reviewStatuses(prev), prev);
			if (!review) {
				sha = prev;
				continue;
			}
			if (review.state !== 'success') {
				return no(`the review on ${prev.slice(0, 7)} is ${review.state}`);
			}
			const change = prDiffChange(await deps.prDiff(prev), await deps.prDiff(headSha));
			if (change) return no(`the PR's diff changed since ${prev.slice(0, 7)}: ${change}`);
			const n = merges.length;
			return {
				carry: true,
				from: prev,
				source: review,
				merges,
				description: `Pass carried from ${prev.slice(0, 7)}: ${n} main-only merge${n === 1 ? '' : 's'}, same diff (#2438)`
			};
		}
		return no(`no review within ${CARRY_MAX_MERGES} refresh merges`);
	} catch (e) {
		return no(`could not check, ${(e as Error).message}`);
	}
}
