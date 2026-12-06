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

	it('promote POSTs to v10 promote', async () => {
		const f = fakeFetch(201, {});
		await vercelClient({ token: 'tok', teamId: 'team_1', fetch: f.fetch }).promote(
			'prj_1',
			'dpl_1'
		);
		expect(f.calls[0]!.url).toBe(
			'https://api.vercel.com/v10/projects/prj_1/promote/dpl_1?teamId=team_1'
		);
		expect(f.calls[0]!.init?.method).toBe('POST');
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
