// The release gate's first job (spec §4): decide, without Playwright or npm
// deps, whether this Vercel status is a production build of main's head.
// Only then does the `release` job run, so a preview or stale status never
// enters the `release` concurrency group and cancels a real check.
//
// Runs on plain Node 24 (erasable TypeScript, node: only). Appends
// check=true|false to $GITHUB_OUTPUT.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { planRelease, type Plan } from './gate.ts';
import { deploymentIdFromInspectorUrl, vercelClient, type Deployment } from './vercel.ts';

export interface PlanDeps {
	getDeployment(id: string): Promise<Deployment>;
	mainHead(): string;
}

export async function planFromStatus(
	status: { targetUrl: string; sha: string },
	deps: PlanDeps
): Promise<{ check: boolean; reason: Plan | 'skip:no-deployment-id'; deployment?: Deployment }> {
	const id = deploymentIdFromInspectorUrl(status.targetUrl);
	if (!id) return { check: false, reason: 'skip:no-deployment-id' };
	const deployment = await deps.getDeployment(id);
	const reason = planRelease({ deployment, statusSha: status.sha, mainHead: deps.mainHead() });
	return reason === 'check' ? { check: true, reason, deployment } : { check: false, reason };
}

export function env(name: string): string {
	const v = process.env[name];
	if (!v) throw new Error(`${name} is not set`);
	return v;
}

export function mainHead(): string {
	return execFileSync('gh', ['api', `repos/${env('GH_REPO')}/commits/main`, '--jq', '.sha'], {
		encoding: 'utf8'
	}).trim();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const vercel = vercelClient({ token: env('VERCEL_TOKEN'), teamId: env('VERCEL_ORG_ID') });
	const result = await planFromStatus(
		{ targetUrl: env('STATUS_TARGET_URL'), sha: env('STATUS_SHA') },
		{ getDeployment: (id) => vercel.getDeployment(id), mainHead }
	);
	console.log(`${env('STATUS_SHA')}: ${result.reason}`);
	const out = process.env['GITHUB_OUTPUT'];
	if (out) appendFileSync(out, `check=${result.check}\n`);
}
