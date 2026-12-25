// The release gate's first job (spec §4): decide, without Playwright or npm
// deps, whether this Vercel status is a production build of main worth
// checking: main's head, or an older commit still newer than the live one
// (#3066). Only then does the `release` job run, so a preview or stale status
// never enters the `release` concurrency group and cancels a real check.
//
// Runs on plain Node 26 (erasable TypeScript, node: only). Appends
// check=true|false to $GITHUB_OUTPUT.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { planRelease, type Plan } from './gate.ts';
import {
	deploymentIdFromInspectorUrl,
	liveCommit,
	vercelClient,
	type Deployment,
	type DeploymentSummary
} from './vercel.ts';

export interface PlanDeps {
	getDeployment(id: string): Promise<Deployment>;
	mainHead(): string;
	/** The commit the live game was built from. Throws when it cannot be read. */
	liveCommit(projectId: string): Promise<string>;
	/** Whether `newer` is `older` or descends from it. Throws when it cannot tell. */
	contains(newer: string, older: string): boolean;
	/** The project's newest production deployments. */
	productionDeployments(projectId: string): Promise<DeploymentSummary[]>;
	/** The plan job is not given it, and takes it from the deployment. */
	projectId?: string | undefined;
	log?(line: string): void;
}

export type Reason =
	| Exclude<Plan, 'older-than-main'>
	| 'skip:no-deployment-id'
	| 'skip:not-on-main'
	| 'skip:not-newer-than-live'
	| 'skip:newer-build-ready'
	| 'skip:ancestry-unknown';

/** A build main has moved past: check it only if it is sure to move the live game forward. */
async function planOlder(
	deployment: Deployment,
	sha: string,
	head: string,
	deps: PlanDeps
): Promise<Reason> {
	try {
		const projectId = deps.projectId ?? deployment.projectId;
		if (!projectId) throw new Error('Vercel does not say which project the deployment is in');
		if (!deps.contains(head, sha)) return 'skip:not-on-main';
		const live = await deps.liveCommit(projectId);
		if (sha === live || !deps.contains(sha, live)) return 'skip:not-newer-than-live';
		// Newer runs in the `release` group cancel older ones, so a late status for
		// this build would throw away the check of a newer build already under way.
		const rows = await deps.productionDeployments(projectId);
		const at = rows.find((d) => d.id === deployment.id)?.createdAt ?? null;
		if (at === null) throw new Error(`Vercel does not say when ${deployment.id} was created`);
		const newer = rows.some(
			(d) =>
				d.id !== deployment.id &&
				d.target === 'production' &&
				d.state === 'READY' &&
				(d.createdAt === null || d.createdAt > at)
		);
		return newer ? 'skip:newer-build-ready' : 'check';
	} catch (e) {
		deps.log?.(`::warning::${sha}: cannot place this build: ${(e as Error).message}`);
		return 'skip:ancestry-unknown';
	}
}

export async function planFromStatus(
	status: { targetUrl: string; sha: string },
	deps: PlanDeps
): Promise<{ check: boolean; reason: Reason; deployment?: Deployment }> {
	const id = deploymentIdFromInspectorUrl(status.targetUrl);
	if (!id) return { check: false, reason: 'skip:no-deployment-id' };
	const deployment = await deps.getDeployment(id);
	const head = deps.mainHead();
	const plan = planRelease({ deployment, statusSha: status.sha, mainHead: head });
	const reason =
		plan === 'older-than-main' ? await planOlder(deployment, status.sha, head, deps) : plan;
	return reason === 'check' ? { check: true, reason, deployment } : { check: false, reason };
}

export function env(name: string): string {
	const v = process.env[name];
	if (!v) throw new Error(`${name} is not set`);
	return v;
}

function ghApi(path: string, jq: string): string {
	return execFileSync('gh', ['api', `repos/${env('GH_REPO')}/${path}`, '--jq', jq], {
		encoding: 'utf8'
	}).trim();
}

export function mainHead(): string {
	return ghApi('commits/main', '.sha');
}

/** Asks GitHub, since the workflow's checkout has no history. */
export function contains(newer: string, older: string): boolean {
	const status = ghApi(`compare/${older}...${newer}?per_page=1`, '.status');
	if (status === 'ahead' || status === 'identical') return true;
	if (status === 'behind' || status === 'diverged') return false;
	throw new Error(`GitHub compares ${older} and ${newer} as "${status}"`);
}

/** The real answers, for plan.ts and run.ts. */
export function planDeps(vercel: ReturnType<typeof vercelClient>) {
	return {
		getDeployment: (id: string) => vercel.getDeployment(id),
		mainHead,
		liveCommit: (projectId: string) => liveCommit(vercel, projectId),
		contains,
		productionDeployments: (projectId: string) => vercel.listProductionDeployments(projectId),
		log: (line: string) => console.log(line)
	};
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const vercel = vercelClient({ token: env('VERCEL_TOKEN'), teamId: env('VERCEL_ORG_ID') });
	const result = await planFromStatus(
		{ targetUrl: env('STATUS_TARGET_URL'), sha: env('STATUS_SHA') },
		planDeps(vercel)
	);
	console.log(`${env('STATUS_SHA')}: ${result.reason}`);
	const out = process.env['GITHUB_OUTPUT'];
	if (out) appendFileSync(out, `check=${result.check}\n`);
}
