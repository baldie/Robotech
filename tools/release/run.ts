// The release gate's second job, run only when plan.ts said check=true (spec
// §4). It re-plans (main may have moved while it queued), boots the build,
// then promotes or reports. Every input arrives through env.
import { bootCheck } from './boot-check.ts';
import { ghIssueClient, syncBlockedIssue, type Outcome } from './blocked-issue.ts';
import { PROMOTE } from './config.ts';
import { afterCheck } from './gate.ts';
import { env, mainHead, planFromStatus } from './plan.ts';
import { vercelClient } from './vercel.ts';

async function report(outcome: Outcome): Promise<void> {
	try {
		console.log(
			`release-blocked issue: ${await syncBlockedIssue(ghIssueClient(), outcome, PROMOTE)}`
		);
	} catch (e) {
		console.error(`could not update the release-blocked issue: ${(e as Error).message}`);
	}
}

async function run(): Promise<number> {
	const sha = env('STATUS_SHA');
	const runUrl = env('RUN_URL');
	let url = '(unresolved)';
	try {
		const vercel = vercelClient({ token: env('VERCEL_TOKEN'), teamId: env('VERCEL_ORG_ID') });
		const plan = await planFromStatus(
			{ targetUrl: env('STATUS_TARGET_URL'), sha },
			{ getDeployment: (id) => vercel.getDeployment(id), mainHead }
		);
		console.log(`${sha}: ${plan.reason}`);
		if (!plan.check || !plan.deployment) return 0;
		const deployment = plan.deployment;
		url = deployment.url;

		const result = await bootCheck(url, {
			bypass: process.env['VERCEL_AUTOMATION_BYPASS_SECRET'] || undefined,
			// The desktop only, whatever the env says: the phone checks are off (#1430).
			profiles: ['desktop']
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
			await report({ ...result, sha, url, runUrl });
			return 1;
		}
		if (next === 'promote') {
			// The boot check passed: a failure from here on is a promotion failure,
			// and is reported as one.
			try {
				const promoted = await vercel.promote(env('VERCEL_PROJECT_ID'), deployment.id);
				console.log(
					promoted === 'already-production'
						? `${deployment.id} is already production; nothing to promote`
						: `promoted ${deployment.id} to production`
				);
			} catch (e) {
				const reason = (e as Error).message;
				console.error(`promotion failed: ${reason}`);
				await report({ ok: false, stage: 'promote', sha, url, reason, errors: [], runUrl });
				return 1;
			}
		}
		await report({ ok: true, sha });
		return 0;
	} catch (e) {
		const reason = (e as Error).message;
		console.error(reason);
		await report({ ok: false, sha, url, reason, errors: [], runUrl });
		return 1;
	}
}

process.exit(await run());
