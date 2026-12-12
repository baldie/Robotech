// The morning deploy (#944). Vercel builds nothing from 22:00 to 06:00
// Pacific (quiet-hours.mjs), so overnight merges wait. At 06:xx this asks
// Vercel for one production build of main's head; the release gate
// (release.yml) then boot-checks and promotes it as it does any build.
//
// Runs on plain Node 26 (erasable TypeScript, node: only), as plan.ts does.
import { pathToFileURL } from 'node:url';
import { env, mainHead } from './plan.ts';
import { pacificHour } from './quiet-hours.mjs';
import { vercelClient, type DeploymentSummary } from './vercel.ts';

/** The cron fires at 13:05 and 14:05 UTC; one of them is 06:05 Pacific. */
export const MORNING_HOUR = 6;

export type MorningPlan = 'deploy' | 'skip:not-six-pacific' | 'skip:already-deployed';

/**
 * A production deployment of the sha that Vercel did not skip. An ignored
 * build (a quiet-hours or non-main skip) shows as CANCELED and does not count.
 */
export function hasProductionBuild(deployments: DeploymentSummary[], sha: string): boolean {
	return deployments.some(
		(d) => d.target === 'production' && d.sha === sha && d.state !== 'CANCELED'
	);
}

export function planMorning(input: {
	event: string;
	now: Date;
	headSha: string;
	deployments: DeploymentSummary[];
}): MorningPlan {
	if (input.event !== 'workflow_dispatch' && pacificHour(input.now) !== MORNING_HOUR) {
		return 'skip:not-six-pacific';
	}
	if (hasProductionBuild(input.deployments, input.headSha)) return 'skip:already-deployed';
	return 'deploy';
}

export interface MorningDeps {
	event: string;
	now: Date;
	projectId: string;
	repoId: number;
	mainHead(): string;
	vercel: Pick<
		ReturnType<typeof vercelClient>,
		'listProductionDeployments' | 'getProject' | 'createProductionDeployment'
	>;
}

export async function runMorning(
	deps: MorningDeps
): Promise<{ plan: MorningPlan; sha?: string; deployment?: { id: string; url: string } }> {
	// The hour check first: the off-hour cron run costs no API call.
	if (deps.event !== 'workflow_dispatch' && pacificHour(deps.now) !== MORNING_HOUR) {
		return { plan: 'skip:not-six-pacific' };
	}
	const sha = deps.mainHead();
	const deployments = await deps.vercel.listProductionDeployments(deps.projectId);
	const plan = planMorning({ event: deps.event, now: deps.now, headSha: sha, deployments });
	if (plan !== 'deploy') return { plan, sha };
	const project = await deps.vercel.getProject(deps.projectId);
	if (!project.name) throw new Error(`Vercel project ${deps.projectId} has no name`);
	const deployment = await deps.vercel.createProductionDeployment(
		{ id: deps.projectId, name: project.name },
		{ repoId: deps.repoId, ref: 'main', sha }
	);
	return { plan, sha, deployment };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const repoId = Number(env('GH_REPO_ID'));
	if (!Number.isInteger(repoId) || repoId <= 0) throw new Error('GH_REPO_ID is not a number');
	const result = await runMorning({
		event: env('EVENT_NAME'),
		now: new Date(),
		projectId: env('VERCEL_PROJECT_ID'),
		repoId,
		mainHead,
		vercel: vercelClient({ token: env('VERCEL_TOKEN'), teamId: env('VERCEL_ORG_ID') })
	});
	const at = result.sha ? `main ${result.sha}: ` : '';
	const made = result.deployment ? ` ${result.deployment.id} ${result.deployment.url}` : '';
	console.log(`${at}${result.plan}${made}`);
}
