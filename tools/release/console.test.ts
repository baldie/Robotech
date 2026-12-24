import { describe, expect, it } from 'vitest';
import { diagnoseUrl, unexpectedErrors } from './console.ts';

describe('unexpectedErrors', () => {
	it('keeps messages no allowlist entry matches', () => {
		expect(unexpectedErrors(['boom', 'known noise'], [/known noise/])).toEqual(['boom']);
	});
});

describe('diagnoseUrl', () => {
	it('names the Vercel login wall', () => {
		for (const url of ['https://vercel.com/sso-api?url=x', 'https://vercel.com/login?next=x']) {
			const reason = diagnoseUrl(url);
			expect(reason).toContain('behind Vercel Authentication');
			expect(reason).toContain('VERCEL_AUTOMATION_BYPASS_SECRET');
		}
	});
	it('says nothing about the game itself', () => {
		expect(diagnoseUrl('https://robocross.vercel.app/')).toBeNull();
	});
});
