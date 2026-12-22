// The shot rule (#1444, David 2026-12-14): a PR that closes a `bug` issue
// shows the broken moment before and after, as `npm run shot -- … --upload`
// URLs on the `decision-media` branch, or says `No shot: <one-line reason>`
// where a shot cannot show it (sound, a timing race, a tooling bug, or
// `No shot: enemy design` for the pods, the intruders and the boss).
//
// Why: 9 of 138 bugs were "still broken" reports after a closed fix that had
// passed its tests without changing what the player sees.
//
// The merge sweep (merge-sweep.ts) holds a bug PR that has neither and posts
// one comment saying what is missing; it is not labelled `stuck`.
//
// Pure, plain Node 26 (erasable TypeScript, no imports): the merge sweep runs
// it from a sparse checkout.

export const BUG_LABEL = 'bug';
/** The branch `npm run shot -- --upload` puts PNGs on (tools/shot/upload.ts). */
export const MEDIA_BRANCH = 'decision-media';
/** Marks the sweep's one comment on a PR, so it is posted once. */
export const SHOT_RULE_MARK = '<!-- shot-rule (#1444) -->';

/** The body without fenced code blocks or inline code: quoted text never counts. */
function prose(body: string): string {
	return body.replace(/```[\s\S]*?(?:```|$(?![\s\S]))/g, '').replace(/`[^`\n]*`/g, '');
}

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The issues of `repo` a PR body closes with GitHub's keywords (close, fix,
 * resolve and their forms): `#12`, `owner/name#12` or the issue's URL. Sorted.
 */
export function closedIssues(body: string, repo: string): number[] {
	const re =
		/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?[ \t]+(?:([\w.-]+\/[\w.-]+)?#(\d+)\b|https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)\b)/gi;
	const out = new Set<number>();
	for (const m of prose(body).matchAll(re)) {
		const owner = m[1] ?? m[3];
		if (owner !== undefined && owner.toLowerCase() !== repo.toLowerCase()) continue;
		const n = Number(m[2] ?? m[4]);
		if (n > 0) out.add(n);
	}
	return [...out].sort((a, b) => a - b);
}

/** `decision-media` links of `repo`: raw.githubusercontent.com or a github.com blob. */
export function shotUrls(body: string, repo: string): string[] {
	const r = esc(repo);
	const b = esc(MEDIA_BRANCH);
	const re = new RegExp(
		`https://(?:raw\\.githubusercontent\\.com/${r}/${b}|github\\.com/${r}/(?:blob|raw)/${b})/[^\\s)"'<>\\]]+`,
		'gi'
	);
	return [...prose(body).matchAll(re)].map((m) => m[0]);
}

/**
 * The reason on a `No shot: <reason>` line (list marks and bold allowed), or
 * null. A bare `No shot:` or a `<placeholder>` reason does not count.
 */
export function noShotReason(body: string): string | null {
	for (const m of prose(body).matchAll(/^[ \t>*_-]*no shot:?[*_]*:?[ \t]*(.*?)[ \t]*$/gim)) {
		const reason = m[1]!.replace(/[*_]+$/, '').trim();
		if (reason && !/^<[^>]*>$/.test(reason)) return reason;
	}
	return null;
}

export interface ShotGate {
	ok: boolean;
	/** True when the PR closes a bug and shows neither shots nor `No shot:`: the sweep comments. */
	missing: boolean;
	reason: string;
	/** The bug issues the PR closes. */
	bugs?: number[];
}

/** Whether the shot rule lets a PR merge, given the bug issues it closes. */
export function shotRule(input: { body: string; bugIssues: number[]; repo: string }): ShotGate {
	const bugs = input.bugIssues;
	if (bugs.length === 0) return { ok: true, missing: false, reason: 'closes no bug' };
	const urls = shotUrls(input.body, input.repo);
	if (urls.length > 0) {
		return { ok: true, missing: false, reason: `${urls.length} shot URL(s)`, bugs };
	}
	const why = noShotReason(input.body);
	if (why) return { ok: true, missing: false, reason: `No shot: ${why}`, bugs };
	const list = bugs.map((n) => `#${n}`).join(', ');
	return {
		ok: false,
		missing: true,
		reason: `closes bug ${list} with no decision-media shot URL or No shot: line`,
		bugs
	};
}

/** Whether the sweep already posted its shot-rule comment on this PR. */
export function shotNoted(comments: { body: string }[]): boolean {
	return comments.some((c) => c.body.includes(SHOT_RULE_MARK));
}

/** The one comment on a bug PR that shows no shot (#1444). */
export function shotRuleComment(bugs: number[]): string {
	const list = bugs.map((n) => `#${n}`).join(', ');
	return [
		SHOT_RULE_MARK,
		`Waiting on shots: this PR closes bug ${list}, and its body has no \`decision-media\` shot URL and no \`No shot:\` line.`,
		'',
		'Show the broken moment before and after: `npm run build && npm run shot -- <scenario> --upload` on `main` (before) and on this branch (after), ' +
			'read every PNG, and put the printed URLs in the PR body. Add a scenario if none fits (`tools/shot/CLAUDE.md`).',
		'',
		'Where a shot cannot show it (sound, a timing race, a tooling bug), add one line to the body instead: `No shot: <one-line reason>`. ' +
			'A bug about the pods, the intruders or the boss uses `No shot: enemy design` and describes the before and after in words.',
		'',
		'Editing the body is enough; the next sweep merges it. Not labelled `stuck`.',
		'',
		'---',
		'_Merge sweep (#1444)_'
	].join('\n');
}
