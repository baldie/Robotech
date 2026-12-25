// The Vercel REST calls the release gate needs (spec §4). The token goes in a
// header and nowhere else: never into a URL, a log line or an error.

export interface Deployment {
	id: string;
	/** With https://. */
	url: string;
	/** 'production', or null for a preview. */
	target: string | null;
	readyState: string;
	sha: string | null;
	/** The project it belongs to, when Vercel says. */
	projectId?: string;
}

const API = 'https://api.vercel.com';

/**
 * Vercel's commit status links its inspector,
 * https://vercel.com/<scope>/<project>/<id>; the deployment is dpl_<id>.
 */
export function deploymentIdFromInspectorUrl(url: string): string | null {
	let u: URL;
	try {
		u = new URL(url);
	} catch {
		return null;
	}
	if (u.protocol !== 'https:' || u.hostname !== 'vercel.com') return null;
	const parts = u.pathname.split('/').filter(Boolean);
	if (parts.length !== 3 || !/^[A-Za-z0-9]+$/.test(parts[2]!)) return null;
	return `dpl_${parts[2]}`;
}

/** A non-2xx answer from the API. The message never contains the token. */
export class VercelError extends Error {
	// No parameter properties: the workflow runs this with bare node (strip-only).
	readonly status: number;
	readonly apiMessage: string;
	constructor(status: number, apiMessage: string, where: string) {
		super(`Vercel ${where} failed: ${status} ${apiMessage}`);
		this.status = status;
		this.apiMessage = apiMessage;
	}
}

/**
 * The promote job Vercel queues; field names from the REST reference
 * (GET /v9/projects/{id}?rollbackInfo=true) and the CLI's `promote status`.
 */
export interface AliasRequest {
	type: 'promote' | 'rollback';
	jobStatus: 'pending' | 'in-progress' | 'succeeded' | 'failed' | 'skipped';
	toDeploymentId: string;
	fromDeploymentId: string | null;
	requestedAt: number;
}

export interface ProjectState {
	/** The deployment robocross.vercel.app serves now, if Vercel says. */
	productionDeploymentId: string | null;
	lastAliasRequest: AliasRequest | null;
	/** The project's name, which a new deployment must carry. */
	name: string | null;
}

/** A row of GET /v6/deployments. */
export interface DeploymentSummary {
	id: string;
	target: string | null;
	/** QUEUED, BUILDING, READY, ERROR, CANCELED… An ignored build is CANCELED. */
	state: string;
	sha: string | null;
	/** When Vercel created it, epoch ms; null if the row did not say. */
	createdAt: number | null;
}

type RawDeploymentRow = {
	uid: string;
	target?: string | null;
	state?: string;
	readyState?: string;
	created?: number;
	createdAt?: number;
	meta?: { githubCommitSha?: string };
};

function summary(d: RawDeploymentRow): DeploymentSummary {
	return {
		id: d.uid,
		target: d.target ?? null,
		state: d.readyState ?? d.state ?? 'UNKNOWN',
		sha: d.meta?.githubCommitSha ?? null,
		createdAt: d.createdAt ?? d.created ?? null
	};
}

/**
 * Production deployments that Vercel actually built, created after `since`.
 * A build the Ignored Build Step skipped is CANCELED and is not counted
 * here. Vercel does count it toward its 100 a day (#1353), but since #1534 no
 * push creates one and the catch-up never asks in quiet hours, so that is rare.
 */
export function countBuiltSince(rows: DeploymentSummary[], since: number): number {
	return rows.filter(
		(d) =>
			d.target === 'production' &&
			d.state !== 'CANCELED' &&
			d.createdAt !== null &&
			d.createdAt > since
	).length;
}

/** Where a new git deployment comes from (POST /v13/deployments gitSource). */
export interface GitHubSource {
	repoId: number;
	ref: string;
	sha: string;
}

/** What promote() did: moved production, or found it already there. */
export type PromoteResult = 'promoted' | 'already-production';

const ALREADY_PRODUCTION = /already the current production deployment/i;
export const PROMOTE_TIMEOUT_MS = 120_000;
const POLL_MS = 2_000;

export function vercelClient(opts: {
	token: string;
	teamId: string;
	fetch?: typeof fetch;
	sleep?: (ms: number) => Promise<void>;
	now?: () => number;
}) {
	const doFetch = opts.fetch ?? fetch;
	const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
	const now = opts.now ?? Date.now;
	async function call(
		method: string,
		path: string,
		query: Record<string, string> = {},
		body?: unknown
	): Promise<unknown> {
		const qs = new URLSearchParams({ ...query, teamId: opts.teamId });
		const headers: Record<string, string> = { Authorization: `Bearer ${opts.token}` };
		if (body !== undefined) headers['Content-Type'] = 'application/json';
		const res = await doFetch(`${API}${path}?${qs}`, {
			method,
			headers,
			...(body !== undefined ? { body: JSON.stringify(body) } : {})
		});
		const text = await res.text();
		let parsed: unknown = null;
		try {
			parsed = text ? JSON.parse(text) : null;
		} catch {
			// Not JSON; the status line below is still useful.
		}
		if (!res.ok) {
			const message =
				(parsed as { error?: { message?: string } } | null)?.error?.message ?? res.statusText;
			throw new VercelError(res.status, message, `${method} ${path}`);
		}
		return parsed;
	}
	async function getProject(projectId: string): Promise<ProjectState> {
		const p = (await call('GET', `/v9/projects/${encodeURIComponent(projectId)}`, {
			rollbackInfo: 'true'
		})) as {
			name?: string;
			targets?: { production?: { id?: string } | null } | null;
			lastAliasRequest?: AliasRequest | null;
		} | null;
		return {
			productionDeploymentId: p?.targets?.production?.id ?? null,
			lastAliasRequest: p?.lastAliasRequest ?? null,
			name: p?.name ?? null
		};
	}
	return {
		async getDeployment(id: string): Promise<Deployment> {
			const d = (await call('GET', `/v13/deployments/${encodeURIComponent(id)}`)) as {
				id: string;
				url: string;
				target?: string | null;
				readyState: string;
				projectId?: string;
				meta?: { githubCommitSha?: string };
			};
			return {
				id: d.id,
				url: `https://${d.url}`,
				target: d.target ?? null,
				readyState: d.readyState,
				sha: d.meta?.githubCommitSha ?? null,
				...(d.projectId ? { projectId: d.projectId } : {})
			};
		},
		getProject,
		/** The project's newest production deployments, any state. */
		async listProductionDeployments(projectId: string, limit = 50): Promise<DeploymentSummary[]> {
			const r = (await call('GET', '/v6/deployments', {
				projectId,
				target: 'production',
				limit: String(limit)
			})) as { deployments?: RawDeploymentRow[] } | null;
			return (r?.deployments ?? []).map(summary);
		},
		/**
		 * Every production deployment created after `since` (epoch ms), newest
		 * first, following Vercel's `pagination.next` cursor up to `maxPages`.
		 */
		async listProductionDeploymentsSince(
			projectId: string,
			since: number,
			maxPages = 5
		): Promise<DeploymentSummary[]> {
			const out: DeploymentSummary[] = [];
			let until: number | null = null;
			for (let page = 0; page < maxPages; page++) {
				const query: Record<string, string> = {
					projectId,
					target: 'production',
					limit: '100',
					since: String(since)
				};
				if (until !== null) query['until'] = String(until);
				const r = (await call('GET', '/v6/deployments', query)) as {
					deployments?: RawDeploymentRow[];
					pagination?: { next?: number | null } | null;
				} | null;
				out.push(...(r?.deployments ?? []).map(summary));
				const next = r?.pagination?.next ?? null;
				if (next === null || (r?.deployments ?? []).length === 0) break;
				until = next;
			}
			return out;
		},
		/**
		 * Asks Vercel to build a production deployment of a GitHub commit. Since
		 * #1534 this is the only way main reaches production (vercel.json turns
		 * Git deploys of main off). The Ignored Build Step still runs on it.
		 */
		async createProductionDeployment(
			project: { id: string; name: string },
			source: GitHubSource
		): Promise<{ id: string; url: string }> {
			const d = (await call(
				'POST',
				'/v13/deployments',
				{},
				{
					name: project.name,
					project: project.id,
					target: 'production',
					gitSource: { type: 'github', repoId: source.repoId, ref: source.ref, sha: source.sha }
				}
			)) as { id: string; url: string };
			return { id: d.id, url: `https://${d.url}` };
		},
		/**
		 * Points production at deploymentId and waits for the alias job. While
		 * Vercel's auto-assign is still on, a passing build is already production;
		 * that is success, not a 409 to report.
		 */
		async promote(projectId: string, deploymentId: string): Promise<PromoteResult> {
			if ((await getProject(projectId)).productionDeploymentId === deploymentId) {
				return 'already-production';
			}
			try {
				await call(
					'POST',
					`/v10/projects/${encodeURIComponent(projectId)}/promote/${encodeURIComponent(deploymentId)}`
				);
			} catch (e) {
				if (e instanceof VercelError && e.status === 409 && ALREADY_PRODUCTION.test(e.apiMessage)) {
					return 'already-production';
				}
				throw e;
			}
			// 201 and 202 both queue an alias job; production moves when it finishes.
			const deadline = now() + PROMOTE_TIMEOUT_MS;
			let last = 'not started';
			for (;;) {
				const p = await getProject(projectId);
				const job = p.lastAliasRequest;
				if (job && job.toDeploymentId === deploymentId) {
					last = job.jobStatus;
					if (job.jobStatus === 'succeeded' || job.jobStatus === 'skipped') return 'promoted';
					if (job.jobStatus === 'failed') {
						throw new Error(`Vercel's alias job for ${deploymentId} failed`);
					}
				}
				if (now() >= deadline) {
					throw new Error(
						`Vercel's alias job for ${deploymentId} did not finish within ${PROMOTE_TIMEOUT_MS / 1000}s (last status: ${last})`
					);
				}
				await sleep(POLL_MS);
			}
		}
	};
}

/** The commit the live page was built from. Throws rather than guess. */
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
