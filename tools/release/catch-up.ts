// The one deploy workflow (#1416; was morning.ts #944 and catch-up.ts #1014).
// deploy-catch-up.yml runs this on every push to main, every CI completion on
// main, the two morning crons and a dispatch. Every run has one job: ask
// Vercel for one production build of main's head, unless the head already has
// one Vercel did not skip. Only when a run may do that differs by trigger:
//
// - `schedule` (the morning deploy): Vercel builds nothing from 22:00 to 06:00
//   Pacific (quiet-hours.mjs), so overnight merges wait. The crons fire at
//   13:05 and 14:05 UTC; the one that is 06:xx Pacific builds main's head at
//   once, the other stops before any API call.
// - `workflow_dispatch`: as the morning run, at any hour. During quiet hours
//   the build it starts still meets the Ignored Build Step, which skips it.
// - `push` / `workflow_run` (the catch-up): deploy batching (batch.mjs) lets
//   the Ignored Build Step skip a production build of main when another one
//   started less than BATCH_MINUTES ago, so the last merge of a burst may have
//   no build. These runs wait until the window has passed since the last
//   production build, then build main's head if it has none. They do nothing
//   in quiet hours (the morning run builds what landed overnight) or with
//   BATCH_MINUTES = 0 (every merge builds itself).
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
/**
 * A head merged this recently may not have its own push build on Vercel yet.
 * Building it now could race that build into two builds of one commit, so wait
 * and let the push build's Ignored Build Step decide first.
 */
export const SETTLE_MS = 2 * 60_000;
/** Waits per run; a later push or CI completion starts a fresh run anyway. */
export const MAX_ROUNDS = 4;

export type DeploySkip =
	'skip:not-six-pacific' | 'skip:quiet-hours' | 'skip:batching-off' | 'skip:already-deployed';

export type DeployPlan = { plan: 'deploy' } | { plan: 'wait'; ms: number } | { plan: DeploySkip };

/** The morning cron and a dispatch build at once; every other trigger is a catch-up. */
export function isMorningRun(event: string): boolean {
	return event === 'schedule' || event === 'workflow_dispatch';
}

/**
 * A production deployment of the sha that Vercel did not skip. An ignored
 * build (a quiet-hours, batching or non-main skip) shows as CANCELED and does
 * not count.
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
 * deployment list, so a run it stops makes no API call.
 */
export function gate(event: string, now: Date, minutes = BATCH_MINUTES): DeploySkip | null {
	if (event === 'workflow_dispatch') return null;
	if (event === 'schedule') {
		return pacificHour(now) === MORNING_HOUR ? null : 'skip:not-six-pacific';
	}
	if (minutes <= 0) return 'skip:batching-off';
	// The morning run builds whatever landed overnight.
	if (isQuietHour(pacificHour(now))) return 'skip:quiet-hours';
	return null;
}

export function planDeploy(input: {
	event: string;
	now: Date;
	headSha: string;
	/** When the head landed on main (committer date), epoch ms, if known. */
	headMergedAt?: number | null | undefined;
	deployments: DeploymentSummary[];
	minutes?: number | undefined;
}): DeployPlan {
	const minutes = input.minutes ?? BATCH_MINUTES;
	const skip = gate(input.event, input.now, minutes);
	if (skip) return { plan: skip };
	if (hasProductionBuild(input.deployments, input.headSha)) {
		return { plan: 'skip:already-deployed' };
	}
	if (isMorningRun(input.event)) return { plan: 'deploy' };
	const now = input.now.getTime();
	let ms = 0;
	const last = lastBuildAt(input.deployments);
	if (last !== null) ms = last + minutes * 60_000 + MARGIN_MS - now;
	if (input.headMergedAt != null) ms = Math.max(ms, input.headMergedAt + SETTLE_MS - now);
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
	// The gate first: the off-hour cron run costs no API call.
	const skip = gate(deps.event, deps.now(), minutes);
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
			headMergedAt: head.mergedAt,
			deployments,
			minutes
		});
		if (p.plan === 'wait') {
			deps.log(`main ${sha}: inside the batch window, waiting ${Math.ceil(p.ms / 1000)} s`);
			await deps.sleep(p.ms);
			continue;
		}
		if (p.plan !== 'deploy') return { plan: p.plan, sha };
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
