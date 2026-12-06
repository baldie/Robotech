// The release gate's entry point, run by .github/workflows/release.yml when
// Vercel reports a finished build (spec §4). Every input arrives through env.
import { execFileSync } from 'node:child_process';
import { bootCheck, type BootResult } from './boot-check.ts';
import { ghIssueClient, syncBlockedIssue } from './blocked-issue.ts';
import { PROMOTE } from './config.ts';
import { afterCheck, planRelease } from './gate.ts';
import { deploymentIdFromInspectorUrl, vercelClient } from './vercel.ts';

function env(name: string): string {
	const v = process.env[name];
	if (!v) throw new Error(`${name} is not set`);
	return v;
}

function mainHead(): string {
	return execFileSync('gh', ['api', `repos/${env('GH_REPO')}/commits/main`, '--jq', '.sha'], {
		encoding: 'utf8'
	}).trim();
}

async function run(): Promise<number> {
	const sha = env('STATUS_SHA');
	const runUrl = env('RUN_URL');
	const issues = ghIssueClient();
	let url = '(unresolved)';
	try {
		const id = deploymentIdFromInspectorUrl(env('STATUS_TARGET_URL'));
		if (!id) {
			console.log(`skip: no deployment id in ${process.env['STATUS_TARGET_URL']}`);
			return 0;
		}
		const vercel = vercelClient({ token: env('VERCEL_TOKEN'), teamId: env('VERCEL_ORG_ID') });
		const deployment = await vercel.getDeployment(id);
		url = deployment.url;
		const plan = planRelease({ deployment, statusSha: sha, mainHead: mainHead() });
		console.log(`${id} ${url} ${sha}: ${plan}`);
		if (plan !== 'check') return 0;

		const result: BootResult = await bootCheck(url, {
			bypass: process.env['VERCEL_AUTOMATION_BYPASS_SECRET'] || undefined
		});
		console.log(JSON.stringify(result));
		const next = afterCheck({
			ok: result.ok,
			sha,
			mainHeadNow: mainHead(),
			promoteEnabled: PROMOTE
		});
		console.log(`after check: ${next}`);
		if (next === 'skip:superseded') return 0;
		if (!result.ok) {
			console.log(await syncBlockedIssue(issues, { ...result, sha, url, runUrl }));
			return 1;
		}
		if (next === 'promote') await vercel.promote(env('VERCEL_PROJECT_ID'), deployment.id);
		console.log(await syncBlockedIssue(issues, { ok: true, sha }));
		return 0;
	} catch (e) {
		const reason = (e as Error).message;
		console.error(reason);
		await syncBlockedIssue(issues, { ok: false, sha, url, reason, errors: [], runUrl });
		return 1;
	}
}

process.exit(await run());
