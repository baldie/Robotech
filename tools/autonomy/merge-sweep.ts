// Tower's merge sweeper (#816), moved off David's PC into a scheduled workflow
// (.github/workflows/merge-sweep.yml) so a nightly Windows Update restart no
// longer stops it. Every 5 minutes it merges each green PR, oldest first:
//
//   1. open PRs, not drafts (Tower holds a PR by marking it draft), head in
//      this repo (a fork's head is never merged unattended);
//   2. mergeable_state `clean`, and the check runs `ci` and `visual` on the
//      head SHA both `success`;
//   3. under Vercel's daily deploy cap: the production builds Vercel actually
//      made in the last 24 h (#1014; skipped builds do not count), plus what
//      this run's merges may add, stay under 90. Without Vercel credentials it
//      falls back to main's first-parent commits in the last 24 h made
//      06:00-21:59 Pacific (overnight merges do not deploy, #944);
//   4. a merge commit, pinned to the head SHA we checked, 30 s between merges.
//
// Runs on plain Node 26 (erasable TypeScript, node: and globals only), as
// tools/release/morning.ts does. Needs GH_TOKEN and GH_REPO; VERCEL_TOKEN,
// VERCEL_ORG_ID and VERCEL_PROJECT_ID to count real deploys. Tokens are only
// ever sent in a request header, never printed.
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { BATCH_MINUTES } from '../release/batch.mjs';
import { isQuietHour, pacificHour } from '../release/quiet-hours.mjs';
import { countBuiltSince, vercelClient } from '../release/vercel.ts';

/** Vercel Hobby allows 100 deploys a rolling day; David set the line at 90. */
export const DEPLOY_CAP = 90;
export const REQUIRED_CHECKS = ['ci', 'visual'] as const;
export const MERGE_GAP_MS = 30_000;
const DAY_MS = 86_400_000;

export interface OpenPr {
	number: number;
	draft: boolean;
	headSha: string;
	/** `owner/name` of the head branch's repo; null when the fork was deleted. */
	headRepo: string | null;
}

export interface CheckRun {
	id: number;
	name: string;
	status: string;
	conclusion: string | null;
}

export interface MainCommit {
	sha: string;
	parents: string[];
	/** Committer date, ISO-8601: when it landed on main for a merge commit. */
	date: string;
}

/** PRs worth a closer look, oldest (lowest number) first. */
export function candidates(prs: OpenPr[], repo: string): OpenPr[] {
	return prs.filter((pr) => !pr.draft && pr.headRepo === repo).sort((a, b) => a.number - b.number);
}

/**
 * Whether each required check passed. A check that ran more than once (a
 * re-run) counts by its latest run, the one with the highest id.
 */
export function checksGreen(runs: CheckRun[]): { green: boolean; reason: string } {
	for (const name of REQUIRED_CHECKS) {
		const latest = runs
			.filter((r) => r.name === name)
			.reduce<CheckRun | null>((a, r) => (a === null || r.id > a.id ? r : a), null);
		if (!latest) return { green: false, reason: `no ${name} check` };
		if (latest.status !== 'completed') return { green: false, reason: `${name} ${latest.status}` };
		if (latest.conclusion !== 'success') {
			return { green: false, reason: `${name} ${latest.conclusion ?? 'no conclusion'}` };
		}
	}
	return { green: true, reason: 'ci and visual green' };
}

/**
 * main's first-parent commits in the 24 h before `now` that would have
 * deployed: those made outside quiet hours (06:00-21:59 Pacific). Walks parent
 * 0 from `headSha` through `commits`, stopping at the window's edge or the
 * first commit it was not given.
 */
export function deploysInLastDay(commits: MainCommit[], headSha: string, now: Date): number {
	const bySha = new Map(commits.map((c) => [c.sha, c]));
	const since = now.getTime() - DAY_MS;
	let count = 0;
	let at = bySha.get(headSha);
	while (at) {
		const t = Date.parse(at.date);
		if (!(t > since)) break;
		if (!isQuietHour(pacificHour(new Date(t)))) count++;
		const parent = at.parents[0];
		at = parent ? bySha.get(parent) : undefined;
	}
	return count;
}

/**
 * How many deploys this run's merge may add. Without batching every daytime
 * merge builds. With batching (#1014) a run's merges land within one batch
 * window, so they cost at most two builds between them: one at once if the
 * window is clear, and the catch-up of main's head. The first merge reserves
 * both; the rest add nothing.
 */
export function deploysAdded(mergedBefore: number, batchMinutes: number = BATCH_MINUTES): number {
	if (batchMinutes <= 0) return 1;
	return mergedBefore === 0 ? 2 : 0;
}

/** Merge only while this merge, too, stays under the cap. */
export function capAllows(deploys: number): boolean {
	return deploys + 1 < DEPLOY_CAP;
}

export type Verdict =
	{ merge: true; reason: string } | { merge: false; reason: string; stop?: boolean };

/** The whole decision for one PR, given what GitHub says about it now. */
export function decide(input: {
	mergeableState: string;
	headSha: string;
	checkedSha: string;
	runs: CheckRun[];
	deploys: number;
}): Verdict {
	if (input.headSha !== input.checkedSha) {
		return { merge: false, reason: 'head moved since it was listed' };
	}
	if (input.mergeableState !== 'clean') {
		return { merge: false, reason: `mergeable_state ${input.mergeableState}` };
	}
	const checks = checksGreen(input.runs);
	if (!checks.green) return { merge: false, reason: checks.reason };
	if (!capAllows(input.deploys)) {
		return {
			merge: false,
			stop: true,
			reason: `deploy cap: ${input.deploys} deploys in 24 h, cap ${DEPLOY_CAP}`
		};
	}
	return { merge: true, reason: checks.reason };
}

export interface SweepDeps {
	repo: string;
	now(): Date;
	sleep(ms: number): Promise<void>;
	log(line: string): void;
	listOpenPrs(): Promise<OpenPr[]>;
	getPr(n: number): Promise<{ headSha: string; mergeableState: string; draft: boolean }>;
	checkRuns(sha: string): Promise<CheckRun[]>;
	mainCommits(since: Date): Promise<{ headSha: string; commits: MainCommit[] }>;
	/** Production builds Vercel made since then; absent without Vercel credentials. */
	vercelDeploys?(since: Date): Promise<number>;
	/** Defaults to BATCH_MINUTES. */
	batchMinutes?: number;
	merge(n: number, sha: string): Promise<void>;
}

export async function runSweep(deps: SweepDeps): Promise<number[]> {
	const list = candidates(await deps.listOpenPrs(), deps.repo);
	if (list.length === 0) {
		deps.log('no open PRs to sweep');
		return [];
	}
	const start = deps.now();
	const since = new Date(start.getTime() - DAY_MS);
	const batchMinutes = deps.batchMinutes ?? BATCH_MINUTES;
	let deploys: number | null = null;
	if (deps.vercelDeploys) {
		try {
			deploys = await deps.vercelDeploys(since);
			deps.log(`${deploys} production builds on Vercel in the last 24 h (cap ${DEPLOY_CAP})`);
		} catch (e) {
			deps.log(`could not count Vercel deploys (${(e as Error).message}); counting merges instead`);
		}
	}
	if (deploys === null) {
		const main = await deps.mainCommits(since);
		deploys = deploysInLastDay(main.commits, main.headSha, start);
		deps.log(`${deploys} deploying merges on main in the last 24 h (cap ${DEPLOY_CAP})`);
	}

	const merged: number[] = [];
	for (const pr of list) {
		// Read it fresh: an earlier merge can make it behind or conflicting.
		const fresh = await deps.getPr(pr.number);
		if (fresh.draft) {
			deps.log(`#${pr.number}: skip, now a draft`);
			continue;
		}
		const verdict = decide({
			mergeableState: fresh.mergeableState,
			headSha: fresh.headSha,
			checkedSha: pr.headSha,
			runs: await deps.checkRuns(pr.headSha),
			deploys
		});
		if (!verdict.merge) {
			deps.log(`#${pr.number}: skip, ${verdict.reason}`);
			if (verdict.stop) break;
			continue;
		}
		if (merged.length > 0) await deps.sleep(MERGE_GAP_MS);
		try {
			await deps.merge(pr.number, pr.headSha);
		} catch (e) {
			deps.log(`#${pr.number}: merge refused, ${(e as Error).message}`);
			continue;
		}
		merged.push(pr.number);
		if (!isQuietHour(pacificHour(deps.now()))) {
			deploys += deploysAdded(merged.length - 1, batchMinutes);
		}
		deps.log(`#${pr.number}: merged ${pr.headSha.slice(0, 7)} (${verdict.reason})`);
	}
	return merged;
}

// --- GitHub REST, for the workflow ------------------------------------------

export function githubDeps(
	repo: string,
	token: string,
	vercel?: { token: string; teamId: string; projectId: string }
): SweepDeps {
	async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
		const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
			method: init.method ?? 'GET',
			headers: {
				Accept: 'application/vnd.github+json',
				Authorization: `Bearer ${token}`,
				'X-GitHub-Api-Version': '2022-11-28',
				'User-Agent': 'robotech-merge-sweep',
				...(init.body ? { 'Content-Type': 'application/json' } : {})
			},
			...(init.body ? { body: JSON.stringify(init.body) } : {})
		});
		if (!res.ok) {
			const text = (await res.text()).slice(0, 300);
			throw new Error(`${init.method ?? 'GET'} ${path}: ${res.status} ${text}`);
		}
		return (await res.json()) as T;
	}

	type RawPr = {
		number: number;
		draft: boolean;
		head: { sha: string; repo: { full_name: string } | null };
		mergeable_state?: string;
	};

	return {
		repo,
		now: () => new Date(),
		sleep: (ms) => sleep(ms),
		log: (line) => console.log(line),
		async listOpenPrs() {
			const out: OpenPr[] = [];
			for (let page = 1; page <= 10; page++) {
				const rows = await api<RawPr[]>(`/pulls?state=open&per_page=100&page=${page}`);
				for (const r of rows) {
					out.push({
						number: r.number,
						draft: r.draft,
						headSha: r.head.sha,
						headRepo: r.head.repo?.full_name ?? null
					});
				}
				if (rows.length < 100) break;
			}
			return out;
		},
		async getPr(n) {
			// mergeable_state is computed lazily; `unknown` right after a push.
			// One retry after a short wait settles most of those.
			let pr = await api<RawPr>(`/pulls/${n}`);
			if (!pr.mergeable_state || pr.mergeable_state === 'unknown') {
				await sleep(3000);
				pr = await api<RawPr>(`/pulls/${n}`);
			}
			return {
				headSha: pr.head.sha,
				mergeableState: pr.mergeable_state ?? 'unknown',
				draft: pr.draft
			};
		},
		async checkRuns(sha) {
			const out: CheckRun[] = [];
			for (let page = 1; page <= 5; page++) {
				const body = await api<{ check_runs: CheckRun[] }>(
					`/commits/${sha}/check-runs?per_page=100&page=${page}`
				);
				out.push(
					...body.check_runs.map((r) => ({
						id: r.id,
						name: r.name,
						status: r.status,
						conclusion: r.conclusion
					}))
				);
				if (body.check_runs.length < 100) break;
			}
			return out;
		},
		async mainCommits(since) {
			type RawCommit = {
				sha: string;
				parents: { sha: string }[];
				commit: { committer: { date: string } | null };
			};
			// Head first: a merge landing mid-listing then only adds commits
			// newer than the head we walk from.
			const head = await api<{ sha: string }>('/commits/main');
			const commits: MainCommit[] = [];
			for (let page = 1; page <= 10; page++) {
				const rows = await api<RawCommit[]>(
					`/commits?sha=main&since=${since.toISOString()}&per_page=100&page=${page}`
				);
				for (const r of rows) {
					commits.push({
						sha: r.sha,
						parents: r.parents.map((p) => p.sha),
						date: r.commit.committer?.date ?? ''
					});
				}
				if (rows.length < 100) break;
			}
			return { headSha: head.sha, commits };
		},
		...(vercel
			? {
					async vercelDeploys(since: Date) {
						const client = vercelClient({ token: vercel.token, teamId: vercel.teamId });
						const rows = await client.listProductionDeploymentsSince(
							vercel.projectId,
							since.getTime()
						);
						return countBuiltSince(rows, since.getTime());
					}
				}
			: {}),
		async merge(n, sha) {
			await api(`/pulls/${n}/merge`, { method: 'PUT', body: { merge_method: 'merge', sha } });
		}
	};
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const repo = process.env['GH_REPO'];
	const token = process.env['GH_TOKEN'];
	if (!repo || !token) throw new Error('GH_REPO and GH_TOKEN must be set');
	const vToken = process.env['VERCEL_TOKEN'];
	const vTeam = process.env['VERCEL_ORG_ID'];
	const vProject = process.env['VERCEL_PROJECT_ID'];
	const vercel =
		vToken && vTeam && vProject ? { token: vToken, teamId: vTeam, projectId: vProject } : undefined;
	if (!vercel) console.log('no Vercel credentials; the deploy cap counts merges, not deploys');
	const merged = await runSweep(githubDeps(repo, token, vercel));
	console.log(merged.length ? `merged ${merged.map((n) => `#${n}`).join(', ')}` : 'merged none');
}
