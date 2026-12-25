// When to check and when to promote (spec §4): only production builds of main,
// and never one that would move the live game backwards. A build main has moved
// past is still worth checking while it is newer than the live one (#3066).
import type { Deployment } from './vercel.ts';

export type Plan =
	| 'check'
	/** A build of an older commit: plan.ts judges it against main and the live build. */
	| 'older-than-main'
	| 'skip:not-production'
	| 'skip:not-ready'
	| 'skip:sha-mismatch';

export function planRelease(i: {
	deployment: Deployment;
	statusSha: string;
	mainHead: string;
}): Plan {
	if (i.deployment.target !== 'production') return 'skip:not-production';
	if (i.deployment.readyState !== 'READY') return 'skip:not-ready';
	if (i.deployment.sha !== i.statusSha) return 'skip:sha-mismatch';
	return i.statusSha === i.mainHead ? 'check' : 'older-than-main';
}

/**
 * What promoting would do to the live game: `forward` when the build contains
 * the live commit (or is a rebuild of it), `unknown` when that cannot be read.
 */
export type Move = 'forward' | 'backward' | 'unknown';

export type After =
	| 'promote'
	| 'check-only'
	| 'report'
	| 'skip:superseded'
	| 'skip:not-newer-than-live'
	| 'skip:live-unknown';

/**
 * `mainHeadNow` and `move` are read after the check, so a slow check cannot
 * roll production back. A failure is reported only for main's head: once main
 * has moved past it, the next build may hold the fix and answers for itself.
 */
export function afterCheck(i: {
	ok: boolean;
	sha: string;
	mainHeadNow: string;
	move: Move;
	promoteEnabled: boolean;
}): After {
	if (!i.ok) return i.sha === i.mainHeadNow ? 'report' : 'skip:superseded';
	if (i.move === 'backward') return 'skip:not-newer-than-live';
	if (i.move === 'unknown') return 'skip:live-unknown';
	return i.promoteEnabled ? 'promote' : 'check-only';
}
