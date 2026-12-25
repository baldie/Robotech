import { describe, expect, it } from 'vitest';
import { countBuiltSince, deploymentIdFromInspectorUrl, vercelClient } from './vercel.ts';

function fakeFetch(status: number, body: unknown) {
	const calls: { url: string; init: RequestInit | undefined }[] = [];
	const fetch = (async (url: string, init?: RequestInit) => {
		calls.push({ url, init });
		return new Response(JSON.stringify(body), { status });
	}) as unknown as typeof globalThis.fetch;
	return { calls, fetch };
}

describe('deploymentIdFromInspectorUrl', () => {
	it('parses the inspector URL Vercel posts', () => {
		expect(
			deploymentIdFromInspectorUrl(
				'https://vercel.com/david-baldie-s-projects/robotech/4vrS612MyYgDbeHhGod8EmZ9X8HX'
			)
		).toBe('dpl_4vrS612MyYgDbeHhGod8EmZ9X8HX');
	});
	it('refuses anything else', () => {
		expect(deploymentIdFromInspectorUrl('https://evil.example/a/b/c')).toBeNull();
		expect(deploymentIdFromInspectorUrl('https://vercel.com/x')).toBeNull();
		expect(deploymentIdFromInspectorUrl('not a url')).toBeNull();
	});
});

describe('vercelClient', () => {
	it('getDeployment calls v13 with the team and bearer token, and maps fields', async () => {
		const f = fakeFetch(200, {
			id: 'dpl_1',
			url: 'robotech-abc.vercel.app',
			target: 'production',
			readyState: 'READY',
			meta: { githubCommitSha: 'abc' }
		});
		const d = await vercelClient({ token: 'tok', teamId: 'team_1', fetch: f.fetch }).getDeployment(
			'dpl_1'
		);
		expect(f.calls[0]!.url).toBe('https://api.vercel.com/v13/deployments/dpl_1?teamId=team_1');
		expect(new Headers(f.calls[0]!.init?.headers).get('Authorization')).toBe('Bearer tok');
		expect(d).toEqual({
			id: 'dpl_1',
			url: 'https://robotech-abc.vercel.app',
			target: 'production',
			readyState: 'READY',
			sha: 'abc'
		});
	});

	it('getDeployment says which project it is in, when Vercel does', async () => {
		const f = fakeFetch(200, { id: 'dpl_1', url: 'x', readyState: 'READY', projectId: 'prj_1' });
		const d = await vercelClient({ token: 't', teamId: 't', fetch: f.fetch }).getDeployment(
			'dpl_1'
		);
		expect(d.projectId).toBe('prj_1');
	});

	it('errors carry the status, never the token', async () => {
		const f = fakeFetch(403, { error: { message: 'Not authorized' } });
		const err = await vercelClient({ token: 'tok-secret', teamId: 't', fetch: f.fetch })
			.getDeployment('dpl_1')
			.catch((e: unknown) => e as Error);
		expect(err).toBeInstanceOf(Error);
		expect((err as Error).message).toContain('403');
		expect((err as Error).message).toContain('Not authorized');
		expect((err as Error).message).not.toContain('tok-secret');
	});
});

/** Answers each call with the next scripted reply; records every call. */
function scriptedFetch(replies: { status: number; body: unknown }[]) {
	const calls: { url: string; method: string; auth: string | null }[] = [];
	const fetch = (async (url: string, init?: RequestInit) => {
		calls.push({
			url,
			method: init?.method ?? 'GET',
			auth: new Headers(init?.headers).get('Authorization')
		});
		const r = replies.shift();
		if (!r) throw new Error(`unexpected call ${init?.method} ${url}`);
		return new Response(JSON.stringify(r.body), { status: r.status });
	}) as unknown as typeof globalThis.fetch;
	return { calls, fetch };
}

const PROJECT_URL = 'https://api.vercel.com/v9/projects/prj_1?rollbackInfo=true&teamId=team_1';
const PROMOTE_URL = 'https://api.vercel.com/v10/projects/prj_1/promote/dpl_new?teamId=team_1';
const project = (production: string, alias: unknown = null) => ({
	status: 200,
	body: { id: 'prj_1', targets: { production: { id: production } }, lastAliasRequest: alias }
});
const aliasJob = (jobStatus: string, toDeploymentId = 'dpl_new') => ({
	type: 'promote',
	jobStatus,
	toDeploymentId,
	fromDeploymentId: 'dpl_old',
	requestedAt: 1
});

function client(replies: { status: number; body: unknown }[], token = 'tok') {
	const f = scriptedFetch(replies);
	let clock = 0;
	const c = vercelClient({
		token,
		teamId: 'team_1',
		fetch: f.fetch,
		sleep: async (ms) => {
			clock += ms;
		},
		now: () => clock
	});
	return { ...f, c };
}

describe('vercelClient.promote', () => {
	it('skips the POST when the deployment is already production (auto-assign still on)', async () => {
		const t = client([project('dpl_new')]);
		expect(await t.c.promote('prj_1', 'dpl_new')).toBe('already-production');
		expect(t.calls.map((c) => `${c.method} ${c.url}`)).toEqual([`GET ${PROJECT_URL}`]);
		expect(t.calls[0]!.auth).toBe('Bearer tok');
	});

	it('treats the "already the current production deployment" 409 as success', async () => {
		const t = client([
			project('dpl_old'),
			{
				status: 409,
				body: {
					error: {
						code: 'conflict',
						message: 'Deployment dpl_new is already the current production deployment'
					}
				}
			}
		]);
		expect(await t.c.promote('prj_1', 'dpl_new')).toBe('already-production');
	});

	it('any other 409 is a failure', async () => {
		const t = client([
			project('dpl_old'),
			{ status: 409, body: { error: { message: 'A promotion is already in progress' } } }
		]);
		await expect(t.c.promote('prj_1', 'dpl_new')).rejects.toThrow(/409/);
	});

	it('POSTs v10 promote, then polls the alias job until it succeeds', async () => {
		const t = client([
			project('dpl_old'),
			{ status: 201, body: {} },
			project('dpl_old', aliasJob('pending')),
			project('dpl_old', aliasJob('in-progress')),
			project('dpl_new', aliasJob('succeeded'))
		]);
		expect(await t.c.promote('prj_1', 'dpl_new')).toBe('promoted');
		expect(t.calls.map((c) => `${c.method} ${c.url}`)).toEqual([
			`GET ${PROJECT_URL}`,
			`POST ${PROMOTE_URL}`,
			`GET ${PROJECT_URL}`,
			`GET ${PROJECT_URL}`,
			`GET ${PROJECT_URL}`
		]);
	});

	it('a skipped alias job counts as done', async () => {
		const t = client([
			project('dpl_old'),
			{ status: 202, body: {} },
			project('dpl_new', aliasJob('skipped'))
		]);
		expect(await t.c.promote('prj_1', 'dpl_new')).toBe('promoted');
	});

	it("ignores an older job's status until ours appears", async () => {
		const t = client([
			project('dpl_old'),
			{ status: 201, body: {} },
			project('dpl_old', aliasJob('succeeded', 'dpl_older')),
			project('dpl_new', aliasJob('succeeded'))
		]);
		expect(await t.c.promote('prj_1', 'dpl_new')).toBe('promoted');
		expect(t.calls).toHaveLength(4);
	});

	it('a failed alias job is a failure', async () => {
		const t = client([
			project('dpl_old'),
			{ status: 201, body: {} },
			project('dpl_old', aliasJob('failed'))
		]);
		await expect(t.c.promote('prj_1', 'dpl_new')).rejects.toThrow(/failed/);
	});

	it('gives up after two minutes of pending', async () => {
		const replies = [project('dpl_old'), { status: 201, body: {} }];
		for (let i = 0; i < 200; i++) replies.push(project('dpl_old', aliasJob('pending')));
		const t = client(replies);
		await expect(t.c.promote('prj_1', 'dpl_new')).rejects.toThrow(/did not finish within 120s/);
		expect(t.calls.length).toBeLessThan(200);
	});

	it('never puts the token in a URL or an error', async () => {
		const t = client(
			[project('dpl_old'), { status: 500, body: { error: { message: 'boom' } } }],
			'tok-secret'
		);
		const err = await t.c.promote('prj_1', 'dpl_new').catch((e: unknown) => e as Error);
		expect((err as Error).message).toContain('500');
		expect((err as Error).message).not.toContain('tok-secret');
		for (const c of t.calls) expect(c.url).not.toContain('tok-secret');
	});
});

describe('vercelClient deploy-workflow calls (#944, #1416)', () => {
	it('listProductionDeployments asks v6 for the project production rows and maps them', async () => {
		const f = fakeFetch(200, {
			deployments: [
				{
					uid: 'dpl_a',
					target: 'production',
					readyState: 'READY',
					meta: { githubCommitSha: 'abc' }
				},
				{ uid: 'dpl_b', target: 'production', state: 'CANCELED', meta: {} }
			]
		});
		const rows = await vercelClient({
			token: 'tok',
			teamId: 'team_1',
			fetch: f.fetch
		}).listProductionDeployments('prj_1');
		const url = new URL(f.calls[0]!.url);
		expect(url.origin + url.pathname).toBe('https://api.vercel.com/v6/deployments');
		expect(Object.fromEntries(url.searchParams)).toEqual({
			projectId: 'prj_1',
			target: 'production',
			limit: '50',
			teamId: 'team_1'
		});
		expect(f.calls[0]!.init?.method).toBe('GET');
		expect(rows).toEqual([
			{ id: 'dpl_a', target: 'production', state: 'READY', sha: 'abc', createdAt: null },
			{ id: 'dpl_b', target: 'production', state: 'CANCELED', sha: null, createdAt: null }
		]);
	});

	it('createProductionDeployment POSTs v13 with a GitHub gitSource, token only in the header', async () => {
		const f = fakeFetch(200, { id: 'dpl_new', url: 'robotech-new.vercel.app' });
		const d = await vercelClient({
			token: 'tok-secret',
			teamId: 'team_1',
			fetch: f.fetch
		}).createProductionDeployment(
			{ id: 'prj_1', name: 'robotech' },
			{ repoId: 1484141042, ref: 'main', sha: 'abc' }
		);
		const call = f.calls[0]!;
		expect(call.url).toBe('https://api.vercel.com/v13/deployments?teamId=team_1');
		expect(call.init?.method).toBe('POST');
		const headers = new Headers(call.init?.headers);
		expect(headers.get('Authorization')).toBe('Bearer tok-secret');
		expect(headers.get('Content-Type')).toBe('application/json');
		const body = String(call.init?.body);
		expect(JSON.parse(body)).toEqual({
			name: 'robotech',
			project: 'prj_1',
			target: 'production',
			gitSource: { type: 'github', repoId: 1484141042, ref: 'main', sha: 'abc' }
		});
		expect(body).not.toContain('tok-secret');
		expect(call.url).not.toContain('tok-secret');
		expect(d).toEqual({ id: 'dpl_new', url: 'https://robotech-new.vercel.app' });
	});

	it('a refused deployment is a VercelError without the token', async () => {
		const f = fakeFetch(400, { error: { message: 'Invalid gitSource' } });
		const err = await vercelClient({ token: 'tok-secret', teamId: 't', fetch: f.fetch })
			.createProductionDeployment({ id: 'p', name: 'n' }, { repoId: 1, ref: 'main', sha: 's' })
			.catch((e: unknown) => e as Error);
		expect((err as Error).message).toContain('400 Invalid gitSource');
		expect((err as Error).message).not.toContain('tok-secret');
	});

	it('getProject also returns the project name', async () => {
		const f = fakeFetch(200, { id: 'prj_1', name: 'robotech', targets: null });
		const p = await vercelClient({ token: 't', teamId: 't', fetch: f.fetch }).getProject('prj_1');
		expect(p.name).toBe('robotech');
	});

	it('listProductionDeploymentsSince follows pagination.next and reads createdAt', async () => {
		const pages = [
			{
				deployments: [{ uid: 'a', target: 'production', readyState: 'READY', createdAt: 300 }],
				pagination: { next: 299 }
			},
			{
				deployments: [{ uid: 'b', target: 'production', state: 'CANCELED', created: 200 }],
				pagination: { next: null }
			}
		];
		const urls: string[] = [];
		const fetch = (async (url: string) => {
			urls.push(url);
			return new Response(JSON.stringify(pages[urls.length - 1]), { status: 200 });
		}) as unknown as typeof globalThis.fetch;
		const rows = await vercelClient({
			token: 'tok',
			teamId: 'team_1',
			fetch
		}).listProductionDeploymentsSince('prj_1', 100);
		expect(rows.map((r) => [r.id, r.state, r.createdAt])).toEqual([
			['a', 'READY', 300],
			['b', 'CANCELED', 200]
		]);
		const first = Object.fromEntries(new URL(urls[0]!).searchParams);
		expect(first).toMatchObject({ projectId: 'prj_1', target: 'production', since: '100' });
		expect(first['until']).toBeUndefined();
		expect(new URL(urls[1]!).searchParams.get('until')).toBe('299');
		expect(urls).toHaveLength(2);
	});
});

describe('countBuiltSince', () => {
	const r = (state: string, createdAt: number | null, target: string | null = 'production') => ({
		id: 'x',
		target,
		state,
		sha: 'abc',
		createdAt
	});
	it('counts production builds Vercel made after since, in any built state', () => {
		expect(countBuiltSince([r('READY', 10), r('ERROR', 11), r('BUILDING', 12)], 5)).toBe(3);
	});
	it('leaves out skipped (CANCELED) builds, previews, older rows and undated rows', () => {
		expect(
			countBuiltSince([r('CANCELED', 10), r('READY', 10, null), r('READY', 4), r('READY', null)], 5)
		).toBe(0);
	});
});
