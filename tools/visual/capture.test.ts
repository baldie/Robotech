import { describe, expect, it } from 'vitest';
import { BACKDROP_WAIT_MS, shotDeadlineMs, waitForBackdrop } from './capture.ts';
import { SHOTS } from './shots.ts';

describe('shotDeadlineMs', () => {
	it('scales with the frames a shot steps, so long shots get room (#150)', () => {
		// The deck shot steps 60 frames and took up to 190 s on a slow runner.
		const deck = SHOTS.find((s) => s.name === 'deck')!;
		expect(shotDeadlineMs(deck)).toBeGreaterThanOrEqual(300_000);
		const title = SHOTS.find((s) => s.name === 'title')!;
		expect(shotDeadlineMs(title)).toBeLessThan(shotDeadlineMs(deck));
	});

	it('gives every shot at least 2x what the slowest runner measured per frame (~3.2 s)', () => {
		for (const shot of SHOTS) {
			expect(shotDeadlineMs(shot) / shot.frame).toBeGreaterThanOrEqual(2 * 3_200);
		}
	});

	it('all shots together fit inside the visual job with room for setup', () => {
		const total = SHOTS.reduce((sum, s) => sum + shotDeadlineMs(s), 0);
		expect(total).toBeLessThanOrEqual(25 * 60_000);
	});
});

describe('waitForBackdrop (#161 review)', () => {
	/** Just the part of a Playwright page it uses: the flag, read per poll. */
	const page = (raisedAfter: number) => {
		let polls = 0;
		return { evaluate: async () => ++polls > raisedAfter };
	};

	it('returns once the game raises the backdrop flag', async () => {
		expect(await waitForBackdrop(page(2), 2_000, 5)).toBe(true);
	});

	it('gives up after its timeout rather than hang on a stalled image', async () => {
		const start = Date.now();
		expect(await waitForBackdrop(page(Infinity), 100, 5)).toBe(false);
		expect(Date.now() - start).toBeLessThan(1_000);
	});

	it('waits about 8 s at most, well inside every shot deadline', () => {
		expect(BACKDROP_WAIT_MS).toBeLessThanOrEqual(8_000);
		for (const shot of SHOTS) expect(BACKDROP_WAIT_MS).toBeLessThan(shotDeadlineMs(shot) / 4);
	});
});
