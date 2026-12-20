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
// way. A status belongs to one commit, so a new push needs a new review. Only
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
