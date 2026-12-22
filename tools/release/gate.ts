// When to check and when to promote (spec §4): only production builds of
// main's current head, and never one main has already moved past.
import type { Deployment } from './vercel.ts';

export type Plan =
	'check' | 'skip:not-production' | 'skip:not-ready' | 'skip:sha-mismatch' | 'skip:not-main-head';

export function planRelease(i: {
	deployment: Deployment;
	statusSha: string;
	mainHead: string;
}): Plan {
	if (i.deployment.target !== 'production') return 'skip:not-production';
	if (i.deployment.readyState !== 'READY') return 'skip:not-ready';
	if (i.deployment.sha !== i.statusSha) return 'skip:sha-mismatch';
	if (i.statusSha !== i.mainHead) return 'skip:not-main-head';
	return 'check';
}

export type After = 'promote' | 'check-only' | 'skip:superseded' | 'report';

/** mainHeadNow is read after the check, so a slow check cannot roll production back. */
export function afterCheck(i: {
	ok: boolean;
	sha: string;
	mainHeadNow: string;
	promoteEnabled: boolean;
}): After {
	if (i.sha !== i.mainHeadNow) return 'skip:superseded';
	if (!i.ok) return 'report';
	return i.promoteEnabled ? 'promote' : 'check-only';
}
