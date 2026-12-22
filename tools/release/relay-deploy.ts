// When the co-op relay deploys, and from which commit (#2602, card #2546). The
// page and the relay must speak the same MP_VERSION, so the relay follows the
// page: relay-deploy.yml runs this each time the release gate finishes, and it
// answers "deploy" only when the relay is not already what the live page needs.
//
// It asks what is true now instead of trusting the event: Vercel says which
// commit the live page was built from, and the relay's Cloud Run service
// carries the commit it was deployed from as a label. So a run that was missed,
// cancelled or failed is made good by the next one.
//
// Runs on plain Node 26 (erasable TypeScript, node: only), as plan.ts does.
// Appends deploy=true|false and commit=<sha> to $GITHUB_OUTPUT.
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { env } from './plan.ts';
import { vercelClient } from './vercel.ts';

/** Everything the Dockerfile copies into the relay image, plus how it is deployed. */
export const RELAY_PATHS: readonly string[] = [
	'src/server',
	'src/core',
	'tools/multiplayer',
	'Dockerfile',
	'.gcloudignore',
	'package.json',
	'package-lock.json',
	'tsconfig.json',
	'.github/workflows/relay-deploy.yml'
];

/** The Cloud Run label that holds the commit; relay-deploy.yml writes it on every deploy. */
export const COMMIT_LABEL = 'commit';

export interface RelayRun {
	/** github.event_name. */
	event: string;
	/** How the release gate ended (github.event.workflow_run.conclusion). */
	release: string;
	/** The commit the workflow started on: the ref a person picked, for a manual run. */
	head: string;
}

export interface RelayDeps {
	/** The commit the live page was built from. */
	liveCommit(): Promise<string>;
	/** The commit the relay was deployed from, or null if it does not say. */
	relayCommit(): string | null;
	/** Whether anything the relay reads differs between two commits. */
	changed(from: string, to: string): boolean;
}

export interface RelayPlan {
	deploy: boolean;
	/** What to deploy; empty when nothing is. */
	commit: string;
	reason: string;
}

export async function planRelay(run: RelayRun, deps: RelayDeps): Promise<RelayPlan> {
	if (run.event === 'workflow_dispatch') {
		return { deploy: true, commit: run.head, reason: 'started by hand' };
	}
	// A newer gate can cancel one that has already promoted its page, so a
	// cancelled gate is looked into. A failed check never is.
	if (run.release !== 'success' && run.release !== 'cancelled') {
		return { deploy: false, commit: '', reason: `the release gate ended "${run.release}"` };
	}
	const live = await deps.liveCommit();
	const relay = deps.relayCommit();
	if (relay === null) {
		return { deploy: true, commit: live, reason: 'the relay does not say which commit it runs' };
	}
	if (!deps.changed(relay, live)) {
		return {
			deploy: false,
			commit: '',
			reason: `nothing it reads changed from ${relay} to ${live}`
		};
	}
	return {
		deploy: true,
		commit: live,
		reason: `the page is live from ${live}, the relay ran ${relay}`
	};
}

/** Needs the history of both commits. One git does not know counts as changed. */
export function relayChanged(from: string, to: string, cwd = process.cwd()): boolean {
	const args = ['-C', cwd, 'diff', '--quiet', from, to, '--', ...RELAY_PATHS];
	return spawnSync('git', args, { stdio: 'ignore' }).status !== 0;
}

export async function liveCommit(
	vercel: Pick<ReturnType<typeof vercelClient>, 'getProject' | 'getDeployment'>,
	projectId: string
): Promise<string> {
	const id = (await vercel.getProject(projectId)).productionDeploymentId;
	if (!id) throw new Error('Vercel does not say which deployment is live');
	const { sha } = await vercel.getDeployment(id);
	if (!sha) throw new Error(`Vercel does not say which commit ${id} was built from`);
	return sha;
}

/** Reads the label with gcloud, which the workflow has signed in. */
function relayCommit(): string | null {
	const out = execFileSync(
		'gcloud',
		[
			'run',
			'services',
			'describe',
			'robotech-relay',
			'--project=robotech-relay',
			'--region=us-central1',
			`--format=value(metadata.labels.${COMMIT_LABEL})`
		],
		{ encoding: 'utf8' }
	).trim();
	return /^[0-9a-f]{40}$/.test(out) ? out : null;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const plan = await planRelay(
		{ event: env('EVENT_NAME'), release: process.env['RELEASE'] ?? '', head: env('GITHUB_SHA') },
		{
			liveCommit: () =>
				liveCommit(
					vercelClient({ token: env('VERCEL_TOKEN'), teamId: env('VERCEL_ORG_ID') }),
					env('VERCEL_PROJECT_ID')
				),
			relayCommit,
			changed: (from, to) => relayChanged(from, to)
		}
	);
	console.log(`${plan.deploy ? `deploy ${plan.commit}` : 'no deploy'}: ${plan.reason}`);
	const out = process.env['GITHUB_OUTPUT'];
	if (out) appendFileSync(out, `deploy=${plan.deploy}\ncommit=${plan.commit}\n`);
}
