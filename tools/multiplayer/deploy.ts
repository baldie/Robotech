/**
 * The relay's deploy (#1586, spec section 9): `npm run relay:deploy` prints the
 * `gcloud run deploy` command for David's project and runs nothing. How deploys
 * get credentials is David's call, on its own card (constitution §2: secrets);
 * until it is answered this stays a printout. It imports no process launcher on
 * purpose, and a test holds it to that.
 *
 * The settings are #1547's decision: one instance at most (every room shares
 * one process, so the relay never syncs with a copy of itself), none at rest
 * (it scales to zero; the first player after a quiet spell waits for a cold
 * start), and the longest request Cloud Run allows, 60 minutes, because each
 * WebSocket is one request and is cut at that timeout.
 */
import process from 'node:process';
import { pathToFileURL } from 'node:url';

export interface RelayDeploy {
	/** David's Google Cloud project (#1587; an ID, not a secret). */
	readonly project: string;
	/** The Cloud Run service name. */
	readonly service: string;
	/** A Tier 1 region: the free tier is priced on us-central1. */
	readonly region: string;
	readonly maxInstances: number;
	readonly minInstances: number;
	/** Request timeout, seconds: a WebSocket lives at most this long. */
	readonly timeoutSeconds: number;
	/** Requests (open sockets) one instance takes. With one instance this is every socket. */
	readonly concurrency: number;
	readonly cpu: number;
	readonly memory: string;
	/** Cloud Run execution environment: gen2 is required for Cloud Storage FUSE mounts (#2081). */
	readonly executionEnvironment: 'gen1' | 'gen2';
	/** Cloud Storage bucket mounted for persistent high scores (#2081, #2128). */
	readonly hiscoresBucket: string;
	/** Volume name and mount path inside the container for the high-scores bucket. */
	readonly hiscoresVolume: string;
	readonly hiscoresMountPath: string;
	/** Path to the JSON file inside the mounted bucket, passed via `HISCORES_FILE`. */
	readonly hiscoresFile: string;
}

export const RELAY: RelayDeploy = {
	project: 'robotech-relay',
	service: 'robotech-relay',
	region: 'us-central1',
	maxInstances: 1,
	minInstances: 0,
	timeoutSeconds: 3600,
	concurrency: 1000,
	cpu: 1,
	memory: '512Mi',
	executionEnvironment: 'gen2',
	hiscoresBucket: 'robotech-relay-bucket-820747493571',
	hiscoresVolume: 'hiscores',
	hiscoresMountPath: '/mnt/hiscores',
	hiscoresFile: '/mnt/hiscores/hiscores.json'
};

/** The command, one argument per entry. `--source=.` builds the repo's Dockerfile with Cloud Build. */
export function deployCommand(relay: RelayDeploy = RELAY): string[] {
	return [
		'gcloud',
		'run',
		'deploy',
		relay.service,
		`--project=${relay.project}`,
		`--region=${relay.region}`,
		'--source=.',
		`--execution-environment=${relay.executionEnvironment}`,
		`--max-instances=${relay.maxInstances}`,
		`--min-instances=${relay.minInstances}`,
		`--timeout=${relay.timeoutSeconds}`,
		`--concurrency=${relay.concurrency}`,
		`--cpu=${relay.cpu}`,
		`--memory=${relay.memory}`,
		`--add-volume=name=${relay.hiscoresVolume},type=cloud-storage,bucket=${relay.hiscoresBucket}`,
		`--add-volume-mount=volume=${relay.hiscoresVolume},mount-path=${relay.hiscoresMountPath}`,
		`--set-env-vars=HISCORES_FILE=${relay.hiscoresFile}`,
		'--allow-unauthenticated'
	];
}

export function deployText(relay: RelayDeploy = RELAY): string {
	return [
		'The relay deploy (#1586). This script does not run the command below:',
		'how deploys get credentials is waiting on its own credentials card (David\u2019s call).',
		'Once that card is answered, the deploy runs:',
		'',
		`  ${deployCommand(relay).join(' ')}`,
		''
	].join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) console.log(deployText());
