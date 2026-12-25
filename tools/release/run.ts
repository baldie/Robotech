// The release gate's second job, run only when plan.ts said check=true (spec
// §4): release.ts with the real Vercel, GitHub and browser. Every input
// arrives through env.
import { bootCheck } from './boot-check.ts';
import { ghIssueClient, syncBlockedIssue, type Outcome } from './blocked-issue.ts';
import { PROMOTE } from './config.ts';
import { env, planDeps } from './plan.ts';
import { releaseBuild } from './release.ts';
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

const projectId = env('VERCEL_PROJECT_ID');
const vercel = vercelClient({ token: env('VERCEL_TOKEN'), teamId: env('VERCEL_ORG_ID') });

process.exit(
	await releaseBuild(
		{ targetUrl: env('STATUS_TARGET_URL'), sha: env('STATUS_SHA') },
		{
			...planDeps(vercel),
			projectId,
			bootCheck: (url) =>
				bootCheck(url, {
					bypass: process.env['VERCEL_AUTOMATION_BYPASS_SECRET'] || undefined,
					// The desktop only, whatever the env says: the phone checks are off (#1430).
					profiles: ['desktop']
				}),
			promote: (id) => vercel.promote(projectId, id),
			report,
			promoteEnabled: PROMOTE,
			runUrl: env('RUN_URL')
		}
	)
);
