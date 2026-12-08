// Sets the `review` commit status on a pull request's head, as the Robotech
// Runner app (#106). The `main` ruleset requires it, so auto-merge waits for
// the reviewer's word and never takes the agent's say-so for it.
//
//   npm run review:status -- <pr> success --sha <reviewed sha> -m "<description>"
//   npm run review:status -- <pr> failure -m "2 Important: ..." [--url <review link>]
//   npm run review:status -- <pr> pending [-m "<description>"]
//
// Statuses belong to one commit. A new push leaves the new head with no
// `review` status, which the ruleset shows as "Expected" and blocks on, so a
// review never carries over to code it did not see. `success` therefore needs
// the SHA that was reviewed, and is refused if the PR has moved past it.
//
// `success` is also refused on any PR that touches a guarded path. This is the
// hard guard: the path-guard workflow runs the PR's own copy of itself, so a
// PR can switch that one off, but it cannot change this script's copy.
import { pathToFileURL } from 'node:url';
import { APP, mintInstallationToken } from './app-token.ts';
import { judge, type PrFile } from './path-guard.ts';

export const CONTEXT = 'review';
/** GitHub rejects a longer status description. */
const MAX_DESCRIPTION = 140;
const STATES = ['success', 'failure', 'pending'] as const;
export type ReviewState = (typeof STATES)[number];

export interface ReviewArgs {
	pr: number;
	state: ReviewState;
	sha?: string;
	description?: string;
	url?: string;
}

const USAGE =
	'usage: review-status.ts <pr> success|failure|pending [--sha <reviewed sha>] [-m <description>] [--url <link>]';

export function parseArgs(argv: readonly string[]): ReviewArgs | { error: string } {
	const [prArg, stateArg, ...rest] = argv;
	if (prArg === undefined || stateArg === undefined) return { error: USAGE };
	if (!/^\d+$/.test(prArg)) return { error: `"${prArg}" is not a pull request number. ${USAGE}` };
	if (!(STATES as readonly string[]).includes(stateArg)) {
		return { error: `state must be success, failure or pending, not "${stateArg}"` };
	}
	const args: ReviewArgs = { pr: Number(prArg), state: stateArg as ReviewState };
	for (let i = 0; i < rest.length; i += 2) {
		const flag = rest[i]!;
		const value = rest[i + 1];
		if (!['--sha', '-m', '--description', '--url'].includes(flag)) {
			return { error: `unknown flag ${flag}. ${USAGE}` };
		}
		if (value === undefined) return { error: `${flag} needs a value. ${USAGE}` };
		if (flag === '--sha') args.sha = value;
		else if (flag === '-m' || flag === '--description') args.description = value;
		else args.url = value;
	}
	if (args.state !== 'pending' && !args.description?.trim()) {
		return { error: `${args.state} needs a description (-m): say what the review found` };
	}
	if (args.state === 'success' && !args.sha) {
		return {
			error: 'success needs --sha <the commit you reviewed>, so it cannot pass a later push'
		};
	}
	return args;
}

export interface StatusBody {
	state: ReviewState;
	context: string;
	description?: string;
	target_url?: string;
}

export type Plan = { ok: true; sha: string; body: StatusBody } | { ok: false; reason: string };

export function planStatus(args: ReviewArgs, headSha: string): Plan {
	if (args.sha !== undefined) {
		const given = args.sha.toLowerCase();
		if (given.length < 7 || !headSha.toLowerCase().startsWith(given)) {
			return {
				ok: false,
				reason: `#${args.pr} moved: its head is ${headSha.slice(0, 7)}, not the reviewed ${args.sha}. Review the new head.`
			};
		}
	}
	const body: StatusBody = { state: args.state, context: CONTEXT };
	if (args.description !== undefined) {
		const d = args.description.trim();
		body.description = d.length > MAX_DESCRIPTION ? `${d.slice(0, MAX_DESCRIPTION - 1)}…` : d;
	}
	if (args.url !== undefined) body.target_url = args.url;
	return { ok: true, sha: headSha, body };
}

export interface ReviewApi {
	getPull(pr: number): Promise<{ state: string; head: { sha: string }; changed_files: number }>;
	/** The files API, one array per page. */
	listFiles(pr: number): Promise<PrFile[][]>;
	postStatus(sha: string, body: StatusBody): Promise<void>;
}

export async function setReviewStatus(args: ReviewArgs, api: ReviewApi): Promise<string> {
	const pull = await api.getPull(args.pr);
	if (pull.state !== 'open') throw new Error(`#${args.pr} is ${pull.state}; nothing to review`);
	const plan = planStatus(args, pull.head.sha);
	if (!plan.ok) throw new Error(plan.reason);
	if (plan.body.state === 'success') {
		const v = judge(await api.listFiles(args.pr), pull.changed_files);
		if (v.reason) throw new Error(v.reason);
		if (!v.ok) {
			throw new Error(
				`#${args.pr} touches guarded paths (${v.guarded.join(', ')}), so review stays off success: David merges it by hand.`
			);
		}
	}
	await api.postStatus(plan.sha, plan.body);
	return `${CONTEXT} = ${plan.body.state} on #${args.pr} at ${plan.sha.slice(0, 7)}${
		plan.body.description ? `: ${plan.body.description}` : ''
	}`;
}

function appApi(token: string): ReviewApi {
	async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
		const res = await fetch(`https://api.github.com/repos/${APP.repo}${path}`, {
			method: init.method ?? 'GET',
			headers: {
				Accept: 'application/vnd.github+json',
				Authorization: `token ${token}`,
				'X-GitHub-Api-Version': '2022-11-28',
				'User-Agent': 'robotech-runner'
			},
			...(init.body === undefined ? {} : { body: JSON.stringify(init.body) })
		});
		if (!res.ok)
			throw new Error(`GitHub ${init.method ?? 'GET'} ${path}: ${res.status} ${await res.text()}`);
		return (await res.json()) as T;
	}
	return {
		getPull: (pr) => call(`/pulls/${pr}`),
		listFiles: async (pr) => {
			const pages: PrFile[][] = [];
			for (let page = 1; ; page++) {
				const files = await call<PrFile[]>(`/pulls/${pr}/files?per_page=100&page=${page}`);
				pages.push(files);
				if (files.length < 100) return pages;
			}
		},
		postStatus: async (sha, body) => {
			await call(`/statuses/${sha}`, { method: 'POST', body });
		}
	};
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const args = parseArgs(process.argv.slice(2));
	if ('error' in args) {
		console.error(args.error);
		process.exitCode = 2;
	} else {
		try {
			const { token } = await mintInstallationToken();
			console.log(await setReviewStatus(args, appApi(token)));
		} catch (err) {
			console.error(err instanceof Error ? err.message : err);
			process.exitCode = 1;
		}
	}
}
