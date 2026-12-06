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
	/** The deployment robotech.baldie.ai serves now, if Vercel says. */
	productionDeploymentId: string | null;
	lastAliasRequest: AliasRequest | null;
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
		query: Record<string, string> = {}
	): Promise<unknown> {
		const qs = new URLSearchParams({ ...query, teamId: opts.teamId });
		const res = await doFetch(`${API}${path}?${qs}`, {
			method,
			headers: { Authorization: `Bearer ${opts.token}` }
		});
		const text = await res.text();
		let body: unknown = null;
		try {
			body = text ? JSON.parse(text) : null;
		} catch {
			// Not JSON; the status line below is still useful.
		}
		if (!res.ok) {
			const message =
				(body as { error?: { message?: string } } | null)?.error?.message ?? res.statusText;
			throw new VercelError(res.status, message, `${method} ${path}`);
		}
		return body;
	}
	async function getProject(projectId: string): Promise<ProjectState> {
		const p = (await call('GET', `/v9/projects/${encodeURIComponent(projectId)}`, {
			rollbackInfo: 'true'
		})) as {
			targets?: { production?: { id?: string } | null } | null;
			lastAliasRequest?: AliasRequest | null;
		} | null;
		return {
			productionDeploymentId: p?.targets?.production?.id ?? null,
			lastAliasRequest: p?.lastAliasRequest ?? null
		};
	}
	return {
		async getDeployment(id: string): Promise<Deployment> {
			const d = (await call('GET', `/v13/deployments/${encodeURIComponent(id)}`)) as {
				id: string;
				url: string;
				target?: string | null;
				readyState: string;
				meta?: { githubCommitSha?: string };
			};
			return {
				id: d.id,
				url: `https://${d.url}`,
				target: d.target ?? null,
				readyState: d.readyState,
				sha: d.meta?.githubCommitSha ?? null
			};
		},
		getProject,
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
