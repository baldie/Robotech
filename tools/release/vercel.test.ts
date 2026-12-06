import { describe, expect, it } from 'vitest';
import { deploymentIdFromInspectorUrl, vercelClient } from './vercel.ts';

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
