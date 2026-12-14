// Toggles to settle (#1433): Experimental toggles whose feature is decided, or
// that have waited too long for a verdict. CLAUDE.md's rule is to delete an
// `EXPERIMENTS` entry once its feature is decided, but nothing reminded anyone,
// so old toggles piled up (13 by 2026-12-14), each a code path to keep working.
// `npm run dispatch` lists them under "Toggles to settle"; Tower then files a
// cleanup ticket (remove the entry, keep the chosen behaviour), or a decision
// card when the choice is still open.
//
// Pure: dispatch.ts reads each entry's issue from GitHub as the app.
import type { Experiment } from '../../src/core/experiments.ts';

/** A toggle that has waited this long since its issue opened is listed too. */
export const TOGGLE_MAX_AGE_DAYS = 14;

/** What GitHub says about the issue an entry names. */
export interface ToggleIssue {
	number: number;
	state: 'open' | 'closed';
	labels: string[];
	/** ISO time it was opened: the entry's age (the entry lands with its issue's work). */
	createdAt?: string;
}

export interface ToggleToSettle {
	param: string;
	label: string;
	issue: number;
	/** Why it is listed: `decided:a`, `issue closed`, `open 20 days`. */
	why: string[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** The `decided:<letter>` labels on an issue. */
export function verdicts(labels: readonly string[]): string[] {
	return labels.filter((l) => /^decided:[a-z]$/.test(l));
}

/**
 * The entries to settle, in registry order: those whose issue is closed or
 * carries a `decided:<letter>` label, or that are older than
 * TOGGLE_MAX_AGE_DAYS. An entry whose issue could not be read is listed as
 * such, so a typo in `issue` never hides one.
 */
export function togglesToSettle(
	experiments: readonly Pick<Experiment, 'param' | 'label' | 'issue'>[],
	issues: ReadonlyMap<number, ToggleIssue>,
	now: Date,
	maxAgeDays: number = TOGGLE_MAX_AGE_DAYS
): ToggleToSettle[] {
	const out: ToggleToSettle[] = [];
	for (const e of experiments) {
		const issue = issues.get(e.issue);
		const why: string[] = [];
		if (!issue) why.push(`issue #${e.issue} not found`);
		else {
			why.push(...verdicts(issue.labels));
			if (issue.state === 'closed') why.push('issue closed');
			const opened = issue.createdAt ? Date.parse(issue.createdAt) : NaN;
			if (Number.isFinite(opened)) {
				const days = Math.floor((now.getTime() - opened) / DAY_MS);
				if (days > maxAgeDays) why.push(`${days} days old`);
			}
		}
		if (why.length > 0) out.push({ param: e.param, label: e.label, issue: e.issue, why });
	}
	return out;
}
