// The two Vercel REST calls the release gate needs (spec §4). The token goes
// in a header and nowhere else: never into a URL, a log line or an error.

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

export function vercelClient(opts: { token: string; teamId: string; fetch?: typeof fetch }) {
	const doFetch = opts.fetch ?? fetch;
	async function call(method: string, path: string): Promise<unknown> {
		const res = await doFetch(`${API}${path}?teamId=${encodeURIComponent(opts.teamId)}`, {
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
			throw new Error(`Vercel ${method} ${path} failed: ${res.status} ${message}`);
		}
		return body;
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
		async promote(projectId: string, deploymentId: string): Promise<void> {
			await call(
				'POST',
				`/v10/projects/${encodeURIComponent(projectId)}/promote/${encodeURIComponent(deploymentId)}`
			);
		}
	};
}
