// The catch-up deploy (#1014). Deploy batching (batch.mjs) lets the Ignored
// Build Step skip a production build of main when another one started less
// than BATCH_MINUTES ago, so the last merge of a burst may have no build. This
// runs on every push to main and every CI completion on main
// (deploy-catch-up.yml, newest run wins): it waits until the batch window has
// passed since the last production build, then asks Vercel for one production
// build of main's head if the head has none. The Ignored Build Step runs on
// that build too (and lets it through: the window has passed), and the release
// gate (release.yml) boot-checks and promotes it like any other.
//
// Runs on plain Node 26 (erasable TypeScript, node: only), as morning.ts does.
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { BATCH_MINUTES } from './batch.mjs';
import { hasProductionBuild } from './morning.ts';
import { execFileSync } from 'node:child_process';
import { env } from './plan.ts';
import { isQuietHour, pacificHour } from './quiet-hours.mjs';
import { vercelClient, type DeploymentSummary } from './vercel.ts';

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

export type CatchUpPlan =
	| { plan: 'deploy' }
	| { plan: 'wait'; ms: number }
	| { plan: 'skip:batching-off' | 'skip:quiet-hours' | 'skip:already-deployed' };

/** When the newest production build Vercel did not skip was created. */
export function lastBuildAt(deployments: DeploymentSummary[]): number | null {
	let at: number | null = null;
	for (const d of deployments) {
		if (d.target !== 'production' || d.state === 'CANCELED' || d.createdAt === null) continue;
		if (at === null || d.createdAt > at) at = d.createdAt;
	}
	return at;
}

export function planCatchUp(input: {
	now: Date;
	headSha: string;
	/** When the head landed on main (committer date), epoch ms, if known. */
	headMergedAt?: number | null;
	deployments: DeploymentSummary[];
	minutes?: number;
}): CatchUpPlan {
	const minutes = input.minutes ?? BATCH_MINUTES;
	if (minutes <= 0) return { plan: 'skip:batching-off' };
	// The morning deploy builds whatever landed overnight.
	if (isQuietHour(pacificHour(input.now))) return { plan: 'skip:quiet-hours' };
	if (hasProductionBuild(input.deployments, input.headSha)) {
		return { plan: 'skip:already-deployed' };
	}
	const now = input.now.getTime();
	let ms = 0;
	const last = lastBuildAt(input.deployments);
	if (last !== null) ms = last + minutes * 60_000 + MARGIN_MS - now;
	if (input.headMergedAt != null) ms = Math.max(ms, input.headMergedAt + SETTLE_MS - now);
	return ms > 0 ? { plan: 'wait', ms } : { plan: 'deploy' };
}

export interface CatchUpDeps {
	now(): Date;
	sleep(ms: number): Promise<void>;
	log(line: string): void;
	projectId: string;
	repoId: number;
	minutes?: number;
	mainHead(): { sha: string; mergedAt: number | null };
	vercel: Pick<
		ReturnType<typeof vercelClient>,
		'listProductionDeployments' | 'getProject' | 'createProductionDeployment'
	>;
}

export type CatchUpResult = {
	plan: Exclude<CatchUpPlan['plan'], 'wait'> | 'skip:still-in-window';
	sha?: string;
	deployment?: { id: string; url: string };
};

export async function runCatchUp(deps: CatchUpDeps): Promise<CatchUpResult> {
	const minutes = deps.minutes ?? BATCH_MINUTES;
	if (minutes <= 0) return { plan: 'skip:batching-off' };
	let sha = '';
	for (let round = 0; round < MAX_ROUNDS; round++) {
		// Read the head fresh each round: more merges may land while we wait.
		const head = deps.mainHead();
		sha = head.sha;
		const deployments = await deps.vercel.listProductionDeployments(deps.projectId);
		const p = planCatchUp({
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
	const result = await runCatchUp({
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
