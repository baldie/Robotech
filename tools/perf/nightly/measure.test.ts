import { describe, expect, it } from 'vitest';
import { openCard } from './measure.ts';

/** A page whose loading card opens after `opensAt` frames. */
const pageWith = (opensAt: number, ready: string) => {
	const page = {
		frames: 0,
		clock: { fastForward: () => Promise.resolve(void page.frames++) },
		waitForTimeout: () => Promise.resolve(),
		evaluate: (what: string) =>
			Promise.resolve(what.endsWith('card') ? (page.frames < opensAt ? 'fade' : 'open') : ready)
	};
	return page;
};
const open = (page: ReturnType<typeof pageWith>, ms?: number) =>
	openCard(page as unknown as Parameters<typeof openCard>[0], ms);

describe('a timed fight waits for the loading card (#4269)', () => {
	it('steps until the card has opened, and no further', async () => {
		const page = pageWith(70, 'ready');
		await open(page);
		expect(page.frames).toBe(70);
	});

	it('fails the load when the card gave up before the shaders were in', async () => {
		await expect(open(pageWith(3, 'capped'))).rejects.toThrow('gave up waiting: capped');
	});

	it('fails the load when the card never opens', async () => {
		await expect(open(pageWith(Infinity, 'ready'), 5)).rejects.toThrow('never opened');
	});
});
