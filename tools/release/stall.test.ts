import { EventEmitter } from 'node:events';
import type { Page } from 'playwright';
import { describe, expect, it } from 'vitest';
import { waitForFrames } from './frames.ts';
import { PageTrace, pathOnly, shortStall } from './stall.ts';

const SECRET = 'bypass-secret-123';
const req = (url: string) => ({
	url: () => url,
	headers: () => ({ 'x-vercel-protection-bypass': SECRET })
});

/** A page that never draws: its wait times out and it answers probes as told. */
function stuckPage(opts: { answers?: boolean } = {}) {
	const page = new EventEmitter() as EventEmitter & Record<string, unknown>;
	page['waitForFunction'] = async () => {
		throw new Error('Timeout 1ms exceeded');
	};
	page['locator'] = () => ({ textContent: async () => 'Loading the city…' });
	page['evaluate'] = async () => {
		if (opts.answers === false) return new Promise(() => undefined);
		return { ready: false, frames: 4 };
	};
	return page as unknown as Page & EventEmitter;
}

describe('stall report (#4499)', () => {
	it('names the unfinished request and the frame count', async () => {
		const page = stuckPage();
		const trace = new PageTrace(page);
		const done = req(`https://x.test/index.html?token=${SECRET}`);
		const hung = req(`https://x.test/assets/city-kit.glb?v=${SECRET}`);
		const bad = req('https://x.test/assets/missing.png');
		for (const r of [done, hung, bad]) page.emit('request', r);
		page.emit('requestfinished', done);
		page.emit('requestfailed', bad);
		page.emit('load');
		const reason = await waitForFrames(page, 30, 1, trace);
		expect(reason).toContain('did not report 30 rendered frames within 0.001s');
		expect(reason).toContain('4 frames drawn');
		expect(reason).toContain('ready flag not set');
		expect(reason).toContain('unfinished: /assets/city-kit.glb');
		expect(reason).toContain('failed: /assets/missing.png');
		expect(reason).toContain('page answered a probe');
		expect(reason).toMatch(/load after \d/);
	});

	it('lets no query string or header value reach the output', async () => {
		const page = stuckPage();
		const trace = new PageTrace(page);
		page.emit('request', req(`https://x.test/a.js?secret=${SECRET}#${SECRET}`));
		page.emit('requestfailed', req(`https://user:${SECRET}@x.test/b.js?k=${SECRET}`));
		const reason = (await waitForFrames(page, 30, 1, trace)) ?? '';
		expect(reason).toContain('/a.js');
		expect(reason).not.toContain(SECRET);
		expect(reason).not.toContain('?');
		expect(pathOnly('not a url?q=1')).toBe('not a url');
	});

	it('says when the page did not answer and never loaded', async () => {
		const page = stuckPage({ answers: false });
		const trace = new PageTrace(page, 50);
		const reason = (await waitForFrames(page, 30, 1, trace)) ?? '';
		expect(reason).toContain('page never reached load');
		expect(reason).toContain('page did not answer a probe');
	});

	it('leaves the reason as before without a trace, and a passing wait alone', async () => {
		const page = stuckPage();
		expect(await waitForFrames(page, 30, 1)).toBe(
			'The game did not report 30 rendered frames within 0.001s (loading line: "Loading the city…")'
		);
		(page as unknown as Record<string, unknown>)['waitForFunction'] = async () => undefined;
		expect(await waitForFrames(page, 30, 1, new PageTrace(page))).toBeNull();
	});

	it('shortens a long list', () => {
		const unfinished = Array.from({ length: 12 }, (_, i) => `/f${i}`);
		expect(
			shortStall({ ready: true, frames: 0, loadMs: 1500, unfinished, failed: [], answered: true })
		).toContain('and 4 more');
	});
});
