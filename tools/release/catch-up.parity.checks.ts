// Parity checks (#1416), shared by catch-up.parity.test.ts (a sample) and
// catch-up.parity.sweep.test.ts (the whole grid): the merged decision in
// catch-up.ts gives the same answers as the two scripts it replaced,
// morning.ts (#944) and catch-up.ts (#1014). The old decisions are copied here
// verbatim as oracles (only renamed, and their optional inputs typed to take undefined), from main before #1416.
import { expect } from 'vitest';
import { BATCH_MINUTES } from './batch.mjs';
import { planDeploy } from './catch-up.ts';
import { isQuietHour, pacificHour } from './quiet-hours.mjs';
import type { DeploymentSummary } from './vercel.ts';

// --- the oracles --------------------------------------------------------------

function oldHasProductionBuild(deployments: DeploymentSummary[], sha: string): boolean {
	return deployments.some(
		(d) => d.target === 'production' && d.sha === sha && d.state !== 'CANCELED'
	);
}

/** morning.ts planMorning, verbatim. */
function oldPlanMorning(input: {
	event: string;
	now: Date;
	headSha: string;
	deployments: DeploymentSummary[];
}): string {
	if (input.event !== 'workflow_dispatch' && pacificHour(input.now) !== 6) {
		return 'skip:not-six-pacific';
	}
	if (oldHasProductionBuild(input.deployments, input.headSha)) return 'skip:already-deployed';
	return 'deploy';
}

function oldLastBuildAt(deployments: DeploymentSummary[]): number | null {
	let at: number | null = null;
	for (const d of deployments) {
		if (d.target !== 'production' || d.state === 'CANCELED' || d.createdAt === null) continue;
		if (at === null || d.createdAt > at) at = d.createdAt;
	}
	return at;
}

/** catch-up.ts planCatchUp, verbatim. */
function oldPlanCatchUp(input: {
	now: Date;
	headSha: string;
	headMergedAt?: number | null | undefined;
	deployments: DeploymentSummary[];
	minutes?: number | undefined;
}): { plan: string; ms?: number } {
	const minutes = input.minutes ?? BATCH_MINUTES;
	if (minutes <= 0) return { plan: 'skip:batching-off' };
	if (isQuietHour(pacificHour(input.now))) return { plan: 'skip:quiet-hours' };
	if (oldHasProductionBuild(input.deployments, input.headSha)) {
		return { plan: 'skip:already-deployed' };
	}
	const now = input.now.getTime();
	let ms = 0;
	const last = oldLastBuildAt(input.deployments);
	if (last !== null) ms = last + minutes * 60_000 + 60_000 - now;
	if (input.headMergedAt != null) ms = Math.max(ms, input.headMergedAt + 2 * 60_000 - now);
	return ms > 0 ? { plan: 'wait', ms } : { plan: 'deploy' };
}

// --- the grid -----------------------------------------------------------------

const MIN = 60_000;
const ALL_HOURS = Array.from({ length: 24 }, (_, h) => h);
/** The given UTC hours of a summer (PDT) and a winter (PST) day, at :05 and :59. */
function times(hours: number[]): Date[] {
	return ['2026-07-15', '2026-01-15'].flatMap((day) =>
		hours.flatMap((h) =>
			[5, 59].map((m) => new Date(Date.parse(`${day}T00:00:00Z`) + (h * 60 + m) * MIN))
		)
	);
}
const HEAD = 'head';

/** Deployment lists relative to now: none, head built, head skipped, recent or old builds. */
function rowSets(now: number): DeploymentSummary[][] {
	const r = (sha: string, state: string, agoMin: number | null, target = 'production') => ({
		id: `dpl_${sha}_${state}_${agoMin}`,
		target,
		state,
		sha,
		createdAt: agoMin === null ? null : now - agoMin * MIN
	});
	return [
		[],
		[r(HEAD, 'READY', 1)],
		[r(HEAD, 'BUILDING', null)],
		[r(HEAD, 'ERROR', 30)],
		[r(HEAD, 'CANCELED', 1)],
		[r(HEAD, 'READY', 1, 'preview')],
		[r('old', 'READY', 2), r(HEAD, 'CANCELED', 1)],
		[r('old', 'READY', BATCH_MINUTES)],
		[r('old', 'READY', BATCH_MINUTES + 2)],
		[r('old', 'READY', 120)],
		[r('old', 'READY', null)],
		[r('old', 'CANCELED', 1), r('older', 'READY', 3)]
	];
}
export interface Grid {
	/** UTC hours of each test day. */
	hours: number[];
	mergedAgo: (number | null | undefined)[];
	minutes: (number | undefined)[];
}
export const FULL_GRID: Grid = {
	hours: ALL_HOURS,
	mergedAgo: [undefined, null, 0.5, 1.9, 5],
	minutes: [undefined, BATCH_MINUTES, 3, 0]
};
/** UTC hours around both crons (13, 14) and both quiet-hours edges, PDT and PST. */
export const SAMPLE_GRID: Grid = {
	hours: [5, 6, 13, 14, 20],
	mergedAgo: [undefined, 0.5, 5],
	minutes: [undefined, 0]
};

function* cases(grid: Grid) {
	for (const now of times(grid.hours)) {
		for (const deployments of rowSets(now.getTime())) {
			for (const ago of grid.mergedAgo) {
				for (const minutes of grid.minutes) {
					const headMergedAt = ago == null ? ago : now.getTime() - ago * MIN;
					yield { now, headSha: HEAD, headMergedAt, deployments, minutes };
				}
			}
		}
	}
}

/** Every morning cron and dispatch case answers as morning.ts did; returns the answers seen. */
export function checkMorningParity(grid: Grid): string[] {
	const seen = new Set<string>();
	for (const c of cases(grid)) {
		for (const event of ['schedule', 'workflow_dispatch']) {
			const want = oldPlanMorning({ event, ...c });
			expect(planDeploy({ event, ...c }).plan, `${event} ${c.now.toISOString()}`).toBe(want);
			seen.add(want);
		}
	}
	return [...seen].sort();
}

/** Every push and CI case answers as catch-up.ts did; returns the answers seen. */
export function checkCatchUpParity(grid: Grid): string[] {
	const seen = new Set<string>();
	for (const c of cases(grid)) {
		for (const event of ['push', 'workflow_run']) {
			const want = oldPlanCatchUp(c);
			expect(planDeploy({ event, ...c }), `${event} ${c.now.toISOString()}`).toEqual(want);
			seen.add(want.plan);
		}
	}
	return [...seen].sort();
}

/** Every answer the old scripts could give. */
export const MORNING_ANSWERS = ['deploy', 'skip:already-deployed', 'skip:not-six-pacific'];
export const CATCH_UP_ANSWERS = [
	'deploy',
	'skip:already-deployed',
	'skip:batching-off',
	'skip:quiet-hours',
	'wait'
];
