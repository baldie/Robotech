import { describe, expect, it } from 'vitest';
import { afterCheck, planRelease } from './gate.ts';
import type { Deployment } from './vercel.ts';

const deployment: Deployment = {
	id: 'dpl_1',
	url: 'https://robotech-abc.vercel.app',
	target: 'production',
	readyState: 'READY',
	sha: 'aaa'
};

describe('planRelease', () => {
	it.each([
		[{}, 'aaa', 'check'],
		[{ target: null }, 'aaa', 'skip:not-production'],
		[{ readyState: 'ERROR' }, 'aaa', 'skip:not-ready'],
		[{ sha: 'zzz' }, 'aaa', 'skip:sha-mismatch'],
		[{}, 'bbb', 'skip:not-main-head']
	] as const)('%j with main at %s → %s', (patch, mainHead, expected) => {
		expect(
			planRelease({ deployment: { ...deployment, ...patch }, statusSha: 'aaa', mainHead })
		).toBe(expected);
	});
});

describe('afterCheck', () => {
	it.each([
		[true, 'aaa', true, 'promote'],
		[true, 'aaa', false, 'check-only'],
		[true, 'bbb', true, 'skip:superseded'],
		[false, 'aaa', true, 'report'],
		// A stale failure must not file an issue against a build that will never ship.
		[false, 'bbb', true, 'skip:superseded']
	] as const)(
		'ok=%s, main now %s, promote=%s → %s',
		(ok, mainHeadNow, promoteEnabled, expected) => {
			expect(afterCheck({ ok, sha: 'aaa', mainHeadNow, promoteEnabled })).toBe(expected);
		}
	);
});
