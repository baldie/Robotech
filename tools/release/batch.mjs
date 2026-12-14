// Deploy batching (#1014). A burst of merges to main makes at most one
// production build per BATCH_MINUTES, not one per merge, and the catch-up
// workflow (deploy-catch-up.yml, catch-up.ts) builds main's head once the
// window has passed, so the newest main still deploys within the window.
//
// The Ignored Build Step (quiet-hours.mjs) runs inside Vercel's build image
// with no Vercel token, so it reads when the last production build started
// from the commit statuses Vercel posts on GitHub (context "Vercel"). The repo
// is public: those reads need no token. Any failure there builds: batching
// must never fail closed into no deploy.
//
// Plain .mjs on purpose, like quiet-hours.mjs: node: and globals only.

/**
 * The kill switch. 0 brings back one production build per merge, and the
 * catch-up runs of deploy-catch-up.yml then do nothing (its morning run still
 * builds what landed overnight). The one place this number lives: the
 * Ignored Build Step, the catch-up and the merge sweep all read it from here.
 */
export const BATCH_MINUTES = 8;

/** How many first-parent ancestors the step walks looking for the last build. */
export const MAX_ANCESTORS = 10;
/** Per GitHub request; the whole step stays well inside Vercel's patience. */
export const FETCH_TIMEOUT_MS = 5_000;

/**
 * @typedef {{ state: string, description: string | null, created_at: string, id?: number, context?: string }} CommitStatus
 */

/**
 * When a production build of this commit last started, from its Vercel
 * statuses, or null if none did. Each build attempt posts `pending` first, then
 * one outcome. An attempt the Ignored Build Step skipped, or that Vercel's rate
 * limit refused, is not a build. A pending with no outcome yet is in flight and
 * counts as started: it may be building now.
 * @param {CommitStatus[]} statuses any contexts, any order
 * @returns {number | null} epoch ms
 */
export function lastBuildStart(statuses) {
	const rows = statuses
		.filter((s) => (s.context ?? 'Vercel') === 'Vercel')
		.map((s) => ({ ...s, t: Date.parse(s.created_at) }))
		.filter((s) => Number.isFinite(s.t))
		.sort((a, b) => a.t - b.t || (a.id ?? 0) - (b.id ?? 0));
	/** @type {number | null} */
	let latest = null;
	/** @type {number | null} */
	let open = null;
	for (const s of rows) {
		if (s.state === 'pending') {
			if (open !== null) latest = open; // an attempt that never closed
			open = s.t;
			continue;
		}
		if (open === null) continue;
		const skipped = /ignored build step|rate limited/i.test(s.description ?? '');
		if (!skipped) latest = open;
		open = null;
	}
	if (open !== null) latest = open;
	return latest;
}

/**
 * The batching decision for a production build of main that quiet hours
 * already allow. `lastStart` is when the newest earlier production build of
 * main started, or null if none is known.
 * @param {{ now: Date, lastStart: number | null, minutes?: number }} input
 * @returns {{ build: boolean, reason: string }}
 */
export function batchDecision({ now, lastStart, minutes = BATCH_MINUTES }) {
	if (minutes <= 0) return { build: true, reason: 'build: batching off (BATCH_MINUTES=0)' };
	if (lastStart === null) {
		return { build: true, reason: 'build: no recent production build of main found' };
	}
	const ago = (now.getTime() - lastStart) / 60_000;
	if (ago < minutes) {
		return {
			build: false,
			reason: `skip: a production build of main started ${ago.toFixed(1)} min ago (batch window ${minutes} min); the catch-up workflow builds main's head when the window ends`
		};
	}
	return {
		build: true,
		reason: `build: last production build of main started ${ago.toFixed(1)} min ago`
	};
}

/**
 * Walks first-parent ancestors of `sha` (not `sha` itself: its own pending is
 * this very attempt) and returns the start of the newest build among them.
 * Stops at the first ancestor with a build, or after MAX_ANCESTORS.
 * @param {string} sha
 * @param {{ commit(sha: string): Promise<{ parents: string[] }>, statuses(sha: string): Promise<CommitStatus[]> }} gh
 * @returns {Promise<number | null>}
 */
export async function lastAncestorBuildStart(sha, gh) {
	let at = (await gh.commit(sha)).parents[0];
	for (let i = 0; at && i < MAX_ANCESTORS; i++) {
		const start = lastBuildStart(await gh.statuses(at));
		if (start !== null) return start;
		at = (await gh.commit(at)).parents[0];
	}
	return null;
}

/**
 * Unauthenticated GitHub REST reads for a public repo.
 * @param {string} repo owner/name
 * @param {typeof fetch} [doFetch]
 */
export function githubReader(repo, doFetch = fetch) {
	/** @param {string} path */
	async function get(path) {
		const res = await doFetch(`https://api.github.com/repos/${repo}${path}`, {
			headers: {
				Accept: 'application/vnd.github+json',
				'X-GitHub-Api-Version': '2022-11-28',
				'User-Agent': 'robotech-ignored-build-step'
			},
			signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
		});
		if (!res.ok) throw new Error(`GET ${path}: ${res.status}`);
		return res.json();
	}
	return {
		/** @param {string} sha */
		async commit(sha) {
			const c = await get(`/commits/${sha}`);
			return { parents: (c.parents ?? []).map((/** @type {{ sha: string }} */ p) => p.sha) };
		},
		/** @param {string} sha */
		async statuses(sha) {
			return /** @type {CommitStatus[]} */ (await get(`/commits/${sha}/statuses?per_page=100`));
		}
	};
}

/**
 * The step's batching check end to end. Never throws: anything it cannot read
 * builds.
 * @param {{ sha: string | undefined, repo: string | undefined, now: Date, minutes?: number, gh?: Parameters<typeof lastAncestorBuildStart>[1] }} input
 * @returns {Promise<{ build: boolean, reason: string }>}
 */
export async function batchCheck({ sha, repo, now, minutes = BATCH_MINUTES, gh }) {
	if (minutes <= 0) return batchDecision({ now, lastStart: null, minutes });
	if (!sha || (!repo && !gh)) {
		return { build: true, reason: 'build: no commit sha or repo to batch against' };
	}
	try {
		const reader = gh ?? githubReader(/** @type {string} */ (repo));
		const lastStart = await lastAncestorBuildStart(sha, reader);
		return batchDecision({ now, lastStart, minutes });
	} catch (e) {
		return {
			build: true,
			reason: `build: could not read earlier builds (${/** @type {Error} */ (e).message}); building rather than risk no deploy`
		};
	}
}
