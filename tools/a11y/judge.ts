// What the accessibility check (#1435) fails on, kept apart from the browser so
// a test can hold it: axe-core's serious and critical violations only. Minor
// and moderate ones are printed, never fatal; a rule axe could not decide
// (`incomplete`, e.g. text over the 3D canvas, whose colour it cannot read) is
// neither.

/** The part of one axe-core result this check reads. */
export interface AxeViolation {
	id: string;
	impact?: 'minor' | 'moderate' | 'serious' | 'critical' | null | undefined;
	help: string;
	helpUrl?: string;
	nodes: { target: unknown[]; failureSummary?: string }[];
}

export const FATAL = new Set(['serious', 'critical']);

/**
 * Rules that fail whatever their impact (#1468): the page has one `<main>`
 * around the canvas and HUD, one `<h1>` that outlasts the title screen, and
 * nothing outside a landmark. axe rates them moderate. (`bypass` is left
 * undecided by axe, never a violation, so it cannot be asserted; the `<main>`
 * is what it looks for.)
 */
export const REQUIRED = new Set(['landmark-one-main', 'page-has-heading-one', 'region']);

/**
 * Contrast is not checked (#1494, David): axe runs with these rules off, and
 * a finding that names one never fails the run.
 */
export const CONTRAST_RULES = ['color-contrast', 'color-contrast-enhanced'];

export function isFatal(v: Pick<AxeViolation, 'impact'> & { id?: string }): boolean {
	if (CONTRAST_RULES.includes(v.id ?? '')) return false;
	return FATAL.has(v.impact ?? '') || REQUIRED.has(v.id ?? '');
}

/** What fails the run: fatal violations, controls Tab never reached, raid-rule failures. */
export function fatalCount(
	violations: readonly Pick<AxeViolation, 'impact' | 'id'>[],
	unreached: readonly string[],
	raid: readonly string[]
): number {
	return violations.filter(isFatal).length + unreached.length + raid.length;
}

/** One line per violation and one indented line per element it names. */
export function formatViolations(screen: string, violations: readonly AxeViolation[]): string[] {
	const lines: string[] = [];
	for (const v of violations) {
		const tag = isFatal(v) ? 'FAIL' : 'note';
		lines.push(`${tag} ${screen}: ${v.id} (${v.impact ?? 'unknown'}) ${v.help}`);
		for (const node of v.nodes) lines.push(`       ${node.target.map(String).join(' > ')}`);
	}
	return lines;
}

/**
 * The raid cutscene (#834) hides the HUD and keeps the scene: with
 * `body[data-scene='raid']` these stay visible (the 3D, its film bars, the
 * pause menu, the lift's fade) and the HUD's controls go. The `<main>` landmark
 * (#1468) first hid the whole game here, since the rule hid every body child
 * but a keep-list.
 */
export const RAID_SHOWN = ['#scene', '#letterbox', '#settings', '#lift-fade'];
export const RAID_HIDDEN = ['#reset', '#menu', '#instruments'];

/** Each element on the wrong side of the raid rule, from its computed `visibility` (missing: not in the page). */
export function raidFailures(visibility: Readonly<Record<string, string | undefined>>): string[] {
	const out: string[] = [];
	for (const id of RAID_SHOWN)
		if (visibility[id] !== 'visible')
			out.push(`${id} is ${visibility[id] ?? 'missing'} in a raid cutscene, it must show`);
	for (const id of RAID_HIDDEN)
		if (visibility[id] !== 'hidden')
			out.push(`${id} is ${visibility[id] ?? 'missing'} in a raid cutscene, the HUD must hide`);
	return out;
}
