// The one deploy workflow (#1416; was morning.ts #944 and catch-up.ts #1014),
// and since #1534 the only way main reaches production: vercel.json turns Git
// deploys of main off, because every push created a Vercel deployment (even
// one the Ignored Build Step then skipped) and those hit the Hobby limit of
// 100 a day (#1353). deploy-catch-up.yml runs this on every push to main,
// every CI completion on main, the two morning crons and a dispatch. Every run
// has one job: ask Vercel for one production build of main's head, unless the
// head already has one Vercel did not skip. Nothing asks from 22:00 to 06:00
// Pacific (quiet-hours.mjs): a skipped build still counts toward the limit.
// Only when a run may ask differs by trigger:
//
// - `schedule` (the morning deploy): overnight merges wait. The crons fire at
//   13:05 and 14:05 UTC; the one that is 06:xx Pacific builds main's head at
//   once, the other stops before any API call.
// - `workflow_dispatch`: as the morning run, at any daytime hour.
// - `push` / `workflow_run` (the catch-up): deploy batching (batch.mjs) makes
//   at most one production build per BATCH_MINUTES. A run builds main's head
//   at once when the last production build is older than the window, else
//   waits until the window has passed and builds the head as it is then. With
//   BATCH_MINUTES = 0 every run builds the head at once.
//
// The release gate (release.yml) boot-checks and promotes the build like any
// other.
//
// Runs on plain Node 26 (erasable TypeScript, node: only), as plan.ts does.
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { BATCH_MINUTES } from './batch.mjs';
import { env } from './plan.ts';
import { isQuietHour, pacificHour } from './quiet-hours.mjs';
import { vercelClient, type DeploymentSummary } from './vercel.ts';

/** The crons fire at 13:05 and 14:05 UTC; one of them is 06:05 Pacific. */
export const MORNING_HOUR = 6;
/** Past the window's edge, so the Ignored Build Step agrees the window is over. */
export const MARGIN_MS = 60_000;
/** Waits per run; a later push or CI completion starts a fresh run anyway. */
export const MAX_ROUNDS = 4;

export type DeploySkip = 'skip:not-six-pacific' | 'skip:quiet-hours' | 'skip:already-deployed';

export type DeployPlan = { plan: 'deploy' } | { plan: 'wait'; ms: number } | { plan: DeploySkip };

/** The morning cron and a dispatch build at once; every other trigger is a catch-up. */
export function isMorningRun(event: string): boolean {
	return event === 'schedule' || event === 'workflow_dispatch';
}

/**
 * A production deployment of the sha that Vercel did not skip. An ignored
 * build (a quiet-hours or non-main skip, or a batching skip from before
 * #1534) shows as CANCELED and does not count.
 */
export function hasProductionBuild(deployments: DeploymentSummary[], sha: string): boolean {
	return deployments.some(
		(d) => d.target === 'production' && d.sha === sha && d.state !== 'CANCELED'
	);
}

/** When the newest production build Vercel did not skip was created. */
export function lastBuildAt(deployments: DeploymentSummary[]): number | null {
	let at: number | null = null;
	for (const d of deployments) {
		if (d.target !== 'production' || d.state === 'CANCELED' || d.createdAt === null) continue;
		if (at === null || d.createdAt > at) at = d.createdAt;
	}
	return at;
}

/**
 * Whether this trigger may act at all at this hour. It needs no head and no
 * deployment list, so a run it stops makes no API call. No trigger asks in
 * quiet hours: the morning run builds whatever landed overnight.
 */
export function gate(event: string, now: Date): DeploySkip | null {
	const hour = pacificHour(now);
	if (event === 'schedule') return hour === MORNING_HOUR ? null : 'skip:not-six-pacific';
	if (isQuietHour(hour)) return 'skip:quiet-hours';
	return null;
}

export function planDeploy(input: {
	event: string;
	now: Date;
	headSha: string;
	deployments: DeploymentSummary[];
	minutes?: number | undefined;
}): DeployPlan {
	const minutes = input.minutes ?? BATCH_MINUTES;
	const skip = gate(input.event, input.now);
	if (skip) return { plan: skip };
	if (hasProductionBuild(input.deployments, input.headSha)) {
		return { plan: 'skip:already-deployed' };
	}
	if (isMorningRun(input.event) || minutes <= 0) return { plan: 'deploy' };
	// No push build exists to race (#1534), so a just-merged head builds at
	// once unless the window since the last production build is still open.
	const last = lastBuildAt(input.deployments);
	const ms = last === null ? 0 : last + minutes * 60_000 + MARGIN_MS - input.now.getTime();
	return ms > 0 ? { plan: 'wait', ms } : { plan: 'deploy' };
}

export interface DeployDeps {
	/** github.event_name of the run. */
	event: string;
	now(): Date;
	sleep(ms: number): Promise<void>;
	log(line: string): void;
	projectId: string;
	repoId: number;
	minutes?: number | undefined;
	mainHead(): { sha: string; mergedAt: number | null };
	vercel: Pick<
		ReturnType<typeof vercelClient>,
		'listProductionDeployments' | 'getProject' | 'createProductionDeployment'
	>;
}

export type DeployResult = {
	plan: Exclude<DeployPlan['plan'], 'wait'> | 'skip:still-in-window';
	sha?: string;
	deployment?: { id: string; url: string };
};

export async function runDeploy(deps: DeployDeps): Promise<DeployResult> {
	const minutes = deps.minutes ?? BATCH_MINUTES;
	// The gate first: the off-hour cron run and quiet hours cost no API call.
	const skip = gate(deps.event, deps.now());
	if (skip) return { plan: skip };
	let sha = '';
	for (let round = 0; round < MAX_ROUNDS; round++) {
		// Read the head fresh each round: more merges may land while we wait.
		const head = deps.mainHead();
		sha = head.sha;
		const deployments = await deps.vercel.listProductionDeployments(deps.projectId);
		const p = planDeploy({
			event: deps.event,
			now: deps.now(),
			headSha: sha,
			deployments,
			minutes
		});
		if (p.plan === 'wait') {
			deps.log(`main ${sha}: inside the batch window, waiting ${Math.ceil(p.ms / 1000)} s`);
			await deps.sleep(p.ms);
			continue;
		}
		if (p.plan !== 'deploy') return { plan: p.plan, sha };
		if (head.mergedAt !== null) {
			deps.log(
				`main ${sha}: merged ${Math.round((deps.now().getTime() - head.mergedAt) / 1000)} s ago`
			);
		}
		const project = await deps.vercel.getProject(deps.projectId);
		if (!project.name) throw new Error(`Vercel project ${deps.projectId} has no name`);
		const deployment = await deps.vercel.createProductionDeployment(
			{ id: deps.projectId, name: project.name },
			{ repoId: deps.repoId, ref: 'main', sha }
		);
		return { plan: 'deploy', sha, deployment };
	}
	return { plan: 'skip:still-in-window', sha };
}

/** main's head and its committer date, through the gh CLI as plan.ts does. */
export function mainHeadWithDate(): { sha: string; mergedAt: number | null } {
	const out = execFileSync(
		'gh',
		['api', `repos/${env('GH_REPO')}/commits/main`, '--jq', '.sha + " " + .commit.committer.date'],
		{ encoding: 'utf8' }
	).trim();
	const [sha, date] = out.split(' ');
	if (!sha) throw new Error('could not read main head');
	const t = Date.parse(date ?? '');
	return { sha, mergedAt: Number.isFinite(t) ? t : null };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const repoId = Number(env('GH_REPO_ID'));
	if (!Number.isInteger(repoId) || repoId <= 0) throw new Error('GH_REPO_ID is not a number');
	const result = await runDeploy({
		// The pre-#1416 deploy-catch-up.yml passes no EVENT_NAME; it only ever
		// ran the catch-up, so an unset name means a push.
		event: process.env.EVENT_NAME || 'push',
		now: () => new Date(),
		sleep: (ms) => sleep(ms),
		log: (line) => console.log(line),
		projectId: env('VERCEL_PROJECT_ID'),
		repoId,
		mainHead: mainHeadWithDate,
		vercel: vercelClient({ token: env('VERCEL_TOKEN'), teamId: env('VERCEL_ORG_ID') })
	});
	const at = result.sha ? `main ${result.sha}: ` : '';
	const made = result.deployment ? ` ${result.deployment.id} ${result.deployment.url}` : '';
	console.log(`${at}${result.plan}${made}`);
}
