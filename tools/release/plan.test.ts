import { describe, expect, it } from 'vitest';
import { planFromStatus } from './plan.ts';
import type { Deployment } from './vercel.ts';

const INSPECTOR =
	'https://vercel.com/david-baldie-s-projects/robotech/4vrS612MyYgDbeHhGod8EmZ9X8HX';
const prod: Deployment = {
	id: 'dpl_4vrS612MyYgDbeHhGod8EmZ9X8HX',
	url: 'https://robotech-abc.vercel.app',
	target: 'production',
	readyState: 'READY',
	sha: 'aaa'
};
const deps = (d: Deployment, head = 'aaa') => ({
	getDeployment: async () => d,
	mainHead: () => head
});

describe('planFromStatus', () => {
	it('checks a production build of main head', async () => {
		expect(await planFromStatus({ targetUrl: INSPECTOR, sha: 'aaa' }, deps(prod))).toEqual({
			check: true,
			reason: 'check',
			deployment: prod
		});
	});
	it('skips a preview of the same commit, so it never enters the release group', async () => {
		const r = await planFromStatus(
			{ targetUrl: INSPECTOR, sha: 'aaa' },
			deps({ ...prod, target: null })
		);
		expect(r).toEqual({ check: false, reason: 'skip:not-production' });
	});
	it('skips a late status for an older main commit', async () => {
		const r = await planFromStatus({ targetUrl: INSPECTOR, sha: 'aaa' }, deps(prod, 'bbb'));
		expect(r).toEqual({ check: false, reason: 'skip:not-main-head' });
	});
	it('skips a status whose link is not a Vercel inspector page, without calling Vercel', async () => {
		let called = false;
		const r = await planFromStatus(
			{ targetUrl: 'https://evil.example/a/b/c', sha: 'aaa' },
			{
				getDeployment: async () => {
					called = true;
					return prod;
				},
				mainHead: () => 'aaa'
			}
		);
		expect(r).toEqual({ check: false, reason: 'skip:no-deployment-id' });
		expect(called).toBe(false);
	});
});
