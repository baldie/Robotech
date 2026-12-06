// Mints short-lived installation tokens for the Robotech Runner GitHub App, the
// identity agents use instead of David's login (spec §2). Tokens last one hour
// and are never written to disk or printed.
//
//   npx tsx tools/autonomy/app-token.ts --check        # prove the app works, print no token
//   npm run gh:app -- issue list                       # run gh as the app; the token stays
//                                                      # inside the child process's env
import { spawnSync } from 'node:child_process';
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const APP = {
	appId: 6079714,
	clientId: 'Iv23lidEZuJsNy0bvUNS',
	repo: 'baldie/Robotech',
	keyPath: join(homedir(), '.robotech-runner', 'app.pem')
} as const;

const b64url = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url');

/** GitHub App JWT: iat backdated 60s for clock drift, exp within GitHub's 10-minute cap. */
export function buildAppJwt(issuer: string, pem: string, nowSeconds: number): string {
	const unsigned = `${b64url({ alg: 'RS256', typ: 'JWT' })}.${b64url({
		iss: issuer,
		iat: nowSeconds - 60,
		exp: nowSeconds + 540
	})}`;
	const signature = createSign('RSA-SHA256').update(unsigned).sign(pem, 'base64url');
	return `${unsigned}.${signature}`;
}

async function github<T>(path: string, auth: string, method = 'GET'): Promise<T> {
	const res = await fetch(`https://api.github.com${path}`, {
		method,
		headers: {
			Accept: 'application/vnd.github+json',
			Authorization: auth,
			'X-GitHub-Api-Version': '2022-11-28',
			'User-Agent': 'robotech-runner'
		}
	});
	if (!res.ok) throw new Error(`GitHub ${method} ${path}: ${res.status} ${await res.text()}`);
	return (await res.json()) as T;
}

export interface InstallationToken {
	token: string;
	expires_at: string;
	permissions: Record<string, string>;
}

export async function mintInstallationToken(): Promise<InstallationToken> {
	const jwt = buildAppJwt(
		APP.clientId,
		readFileSync(APP.keyPath, 'utf8'),
		Math.floor(Date.now() / 1000)
	);
	const install = await github<{ id: number }>(`/repos/${APP.repo}/installation`, `Bearer ${jwt}`);
	return github<InstallationToken>(
		`/app/installations/${install.id}/access_tokens`,
		`Bearer ${jwt}`,
		'POST'
	);
}

async function check(): Promise<void> {
	const minted = await mintInstallationToken();
	const repos = await github<{ repositories: { full_name: string }[] }>(
		'/installation/repositories',
		`token ${minted.token}`
	);
	console.log(`token minted, expires ${minted.expires_at}`);
	console.log(`repositories: ${repos.repositories.map((r) => r.full_name).join(', ')}`);
	console.log(`permissions: ${JSON.stringify(minted.permissions)}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const args = process.argv.slice(2);
	if (args[0] === '--check') {
		await check();
	} else if (args[0] === 'gh') {
		const { token } = await mintInstallationToken();
		const run = spawnSync('gh', args.slice(1), {
			stdio: 'inherit',
			env: { ...process.env, GH_TOKEN: token, GH_REPO: APP.repo }
		});
		process.exitCode = run.status ?? 1;
	} else {
		console.error('usage: app-token.ts --check | gh <gh arguments>');
		process.exitCode = 2;
	}
}
