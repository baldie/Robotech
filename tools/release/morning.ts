// Shim (#1416): the old morning-deploy.yml still runs this path until Tower
// applies the one-workflow edit from PR #1439 (deploy-catch-up.yml with the
// morning crons) and deletes morning-deploy.yml. It runs the merged decision
// in catch-up.ts as a morning run: `schedule` acts only at 06:xx Pacific, a
// dispatch at any hour, neither waits. Delete this file with that workflow.
//
// Runs on plain Node 26 (erasable TypeScript, node: only), as catch-up.ts does.
import { setTimeout as sleep } from 'node:timers/promises';
import { runDeploy, mainHeadWithDate } from './catch-up.ts';
import { env } from './plan.ts';
import { vercelClient } from './vercel.ts';

const repoId = Number(env('GH_REPO_ID'));
if (!Number.isInteger(repoId) || repoId <= 0) throw new Error('GH_REPO_ID is not a number');
const result = await runDeploy({
	event: env('EVENT_NAME'),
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
