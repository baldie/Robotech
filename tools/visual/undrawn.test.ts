import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import type { Browser } from 'playwright';
import { capture } from './capture.ts';
import { FILL_CALLS, UNDRAWN } from './undrawn.ts';

describe('UNDRAWN (#2593)', () => {
	/** A page whose GL context logs what reaches it. */
	const page = () => {
		const calls: string[] = [];
		class WebGL2RenderingContext {}
		const gl = WebGL2RenderingContext.prototype as Record<string, (...args: number[]) => void>;
		for (const name of [...FILL_CALLS, 'linkProgram', 'texImage2D'])
			gl[name] = (...args) => void calls.push(`${name}(${args.join()})`);
		runInNewContext(UNDRAWN, { WebGL2RenderingContext });
		return { calls, gl };
	};

	it('fills no pixel', () => {
		const { calls, gl } = page();
		for (const name of FILL_CALLS) gl[name]!(1);
		expect(calls).toEqual([]);
	});

	it('leaves compiles and uploads alone: what the scene waits on still gets ready', () => {
		const { calls, gl } = page();
		gl['linkProgram']!(1);
		gl['texImage2D']!(2);
		expect(calls).toEqual(['linkProgram(1)', 'texImage2D(2)']);
	});
});

describe('an undrawn capture (#2593)', () => {
	const shot = { name: 'x', about: 'x', query: '', frame: 2 };

	/** A stand-in browser whose page is ready, counts its frames, and never finishes a screenshot. */
	const browser = () => {
		let frames = 0;
		let shots = 0;
		const page = {
			on: () => {},
			addInitScript: async () => {},
			route: async () => {},
			routeWebSocket: async () => {},
			goto: async () => {},
			locator: () => ({ focus: async () => {} }),
			clock: {
				install: async () => {},
				pauseAt: async () => {},
				runFor: async () => void frames++
			},
			evaluate: async (what: string) =>
				what.includes('__robotechFrames')
					? frames
					: what.includes('dataset')
						? {}
						: what === 'probe'
							? `read on frame ${frames}`
							: true,
			screenshot: () => {
				shots++;
				return Promise.reject(new Error('page.screenshot: Timeout 30000ms exceeded.'));
			}
		};
		const context = { newPage: async () => page, close: async () => {} };
		return {
			shots: () => shots,
			browser: { newContext: async () => context } as unknown as Browser
		};
	};

	it('probes the shot frame and never asks for a screenshot', async () => {
		const b = browser();
		const got = await capture(b.browser, 'http://x/', shot, 1000, {
			probe: 'probe',
			undrawn: true
		});
		expect(got.probed).toBe('read on frame 2');
		expect(b.shots()).toBe(0);
	});

	it('refuses a strip, which would be blank', async () => {
		const strip = { undrawn: true, strip: [1] };
		await expect(capture(browser().browser, 'http://x/', shot, 1000, strip)).rejects.toThrow(
			'no strip'
		);
	});
});
