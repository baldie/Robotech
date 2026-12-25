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
		[{ target: null }, 'bbb', 'skip:not-production'],
		// Main has moved on: plan.ts asks whether it is still newer than the live one.
		[{}, 'bbb', 'older-than-main']
	] as const)('%j with main at %s → %s', (patch, mainHead, expected) => {
		expect(
			planRelease({ deployment: { ...deployment, ...patch }, statusSha: 'aaa', mainHead })
		).toBe(expected);
	});
});

describe('afterCheck', () => {
	it.each([
		[true, 'aaa', 'forward', true, 'promote'],
		[true, 'aaa', 'forward', false, 'check-only'],
		// Main moved on: still newer than the live build, so it goes live (#3066).
		[true, 'bbb', 'forward', true, 'promote'],
		// Never backwards, and never on a guess, main's head included.
		[true, 'aaa', 'backward', true, 'skip:not-newer-than-live'],
		[true, 'bbb', 'backward', true, 'skip:not-newer-than-live'],
		[true, 'aaa', 'unknown', true, 'skip:live-unknown'],
		[true, 'bbb', 'unknown', true, 'skip:live-unknown'],
		[false, 'aaa', 'forward', true, 'report'],
		[false, 'aaa', 'unknown', true, 'report'],
		// A stale failure files nothing: the next build of main answers for itself.
		[false, 'bbb', 'forward', true, 'skip:superseded']
	] as const)(
		'ok=%s, main now %s, a move %s, promote=%s → %s',
		(ok, mainHeadNow, move, promoteEnabled, expected) => {
			expect(afterCheck({ ok, sha: 'aaa', mainHeadNow, move, promoteEnabled })).toBe(expected);
		}
	);
});
