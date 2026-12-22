// The merge sweep sets the review record from the reviewer's comment (#1635).
//
// A claude.ai cloud reviewer cannot write commit statuses (its proxy refuses
// them), so it writes its verdict as the first line of one PR comment:
//
//   Review of <sha7>: **Pass**. …            or   **Changes requested**
//   …
//   <!-- follow-up-done: tower-cloud run=<id> -->
//
// Every sweep (merge-sweep.ts, as the Robotech Runner app) reads each open PR
// from this repo, takes the newest such comment posted by `baldie` (cloud
// sessions post as David, #1064) or the app, and, only when its sha is the
// PR's head, sets the `review` commit status on that head: `success` for Pass,
// `failure` for Changes requested, linking the comment. The repo is public, so
// every other author's comments are ignored, a sha that is not the head sets
// nothing (a new push still needs a new review), and a verdict status already
// on the head that is as new as the comment is left alone.
//
// Plain Node 26 (erasable TypeScript, relative imports only): the sweep runs it
// from a sparse checkout.
import { REVIEW_CONTEXT, REVIEW_SETTERS, latestReview, type ReviewStatus } from './review-gate.ts';

/** Whose review comments count: the same accounts that may set the status. */
export const REVIEW_COMMENTERS: readonly string[] = REVIEW_SETTERS;

export interface ReviewComment {
	id: number;
	/** Login of the comment's author; '' when GitHub did not say. */
	author: string;
	body: string;
	createdAt: string;
	url: string;
}

export interface ReviewVerdict {
	/** The sha the comment names: at least 7 hex characters, lower case. */
	sha7: string;
	verdict: 'pass' | 'changes';
}

const FIRST_LINE = /^[ \t]*Review of ([0-9a-f]{7,40}):[ \t]*\*\*(Pass|Changes requested)\*\*/i;
const MARKER = /<!--\s*follow-up-done:\s*\S+\s+run=\S+?\s*-->/;

/** Drops fenced and inline code, so a quoted marker never counts. */
function outsideCode(body: string): string {
	return body.replace(/```[\s\S]*?(?:```|$(?![\s\S]))/g, '').replace(/`[^`\n]*`/g, '');
}

/**
 * The verdict a review comment carries, or null when it is not one: the first
 * line must read `Review of <sha7>: **Pass**` (or `**Changes requested**`) and
 * the body must hold a follow-up-done marker outside code.
 */
export function parseReviewComment(body: string): ReviewVerdict | null {
	const first = body.replace(/^\s*\n/, '').split('\n', 1)[0] ?? '';
	const m = FIRST_LINE.exec(first);
	if (!m) return null;
	if (!MARKER.test(outsideCode(body))) return null;
	return { sha7: m[1]!.toLowerCase(), verdict: /^pass$/i.test(m[2]!) ? 'pass' : 'changes' };
}

const time = (iso: string | undefined): number => {
	const t = Date.parse(iso ?? '');
	return Number.isNaN(t) ? 0 : t;
};

/**
 * The newest review comment from a trusted author (by time, then id), with its
 * verdict; null when there is none.
 */
export function newestReview(
	comments: ReviewComment[]
): { comment: ReviewComment; verdict: ReviewVerdict } | null {
	let best: { comment: ReviewComment; verdict: ReviewVerdict } | null = null;
	for (const c of comments) {
		if (!REVIEW_COMMENTERS.includes(c.author)) continue;
		const verdict = parseReviewComment(c.body);
		if (!verdict) continue;
		const newer =
			best === null ||
			time(c.createdAt) > time(best.comment.createdAt) ||
			(time(c.createdAt) === time(best.comment.createdAt) && c.id > best.comment.id);
		if (newer) best = { comment: c, verdict };
	}
	return best;
}

export type ReviewRecordPlan =
	| { kind: 'none'; reason: string }
	| {
			kind: 'set';
			sha: string;
			state: 'success' | 'failure';
			description: string;
			targetUrl: string;
			commentId: number;
	  };

/**
 * What to do for one PR at `headSha`, given its comments and the commit
 * statuses on its head.
 */
export function planReviewRecord(
	comments: ReviewComment[],
	statuses: ReviewStatus[],
	headSha: string
): ReviewRecordPlan {
	const found = newestReview(comments);
	if (!found) return { kind: 'none', reason: 'no review comment' };
	const { comment, verdict } = found;
	if (!headSha.toLowerCase().startsWith(verdict.sha7)) {
		return { kind: 'none', reason: `newest review is of ${verdict.sha7}, not the head` };
	}
	const state = verdict.verdict === 'pass' ? 'success' : 'failure';
	const current = latestReview(statuses, headSha);
	if (current && current.state !== 'pending') {
		if (current.state === state) return { kind: 'none', reason: `review already ${state}` };
		if (time(current.createdAt) >= time(comment.createdAt)) {
			return { kind: 'none', reason: `review ${current.state} set after the comment` };
		}
	}
	return {
		kind: 'set',
		sha: headSha,
		state,
		description: state === 'success' ? 'Opus review: pass' : 'Opus review: changes requested',
		targetUrl: comment.url,
		commentId: comment.id
	};
}

export interface ReviewRecordPr {
	number: number;
	draft: boolean;
	headSha: string;
	headRepo: string | null;
}

export interface ReviewRecordDeps {
	repo: string;
	log(line: string): void;
	listOpenPrs(): Promise<ReviewRecordPr[]>;
	reviewComments(n: number): Promise<ReviewComment[]>;
	reviewStatuses(sha: string): Promise<ReviewStatus[]>;
	setReviewStatus(s: {
		sha: string;
		state: 'success' | 'failure';
		context: string;
		description: string;
		targetUrl: string;
	}): Promise<void>;
}

/**
 * Sets the review record from the reviewer's comment on every open PR from
 * this repo (drafts too: a verdict is a verdict). Returns the PRs it set a
 * status on. Never throws for one PR: it logs and goes on.
 */
export async function runReviewRecordPass(
	deps: ReviewRecordDeps,
	prs?: ReviewRecordPr[]
): Promise<number[]> {
	const list = (prs ?? (await deps.listOpenPrs())).filter((p) => p.headRepo === deps.repo);
	const set: number[] = [];
	for (const pr of list) {
		try {
			const comments = await deps.reviewComments(pr.number);
			// Only read statuses when a comment could apply.
			const first = planReviewRecord(comments, [], pr.headSha);
			if (first.kind === 'none') continue;
			const plan = planReviewRecord(comments, await deps.reviewStatuses(pr.headSha), pr.headSha);
			if (plan.kind === 'none') continue;
			await deps.setReviewStatus({
				sha: plan.sha,
				state: plan.state,
				context: REVIEW_CONTEXT,
				description: plan.description,
				targetUrl: plan.targetUrl
			});
			set.push(pr.number);
			deps.log(
				`#${pr.number}: review ${plan.state} on ${plan.sha.slice(0, 7)} from comment ${plan.commentId}`
			);
		} catch (e) {
			deps.log(`#${pr.number}: could not set review, ${(e as Error).message}`);
		}
	}
	return set;
}
