import { describe, expect, it } from 'vitest';
import { settleWithin, shotDeadlineMs } from './capture.ts';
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

describe('settleWithin (#155 review)', () => {
	it('passes a value through when the promise settles in time', async () => {
		await expect(settleWithin(Promise.resolve(7), 1000)).resolves.toEqual({
			settled: true,
			value: 7
		});
	});

	it('gives up after the timeout instead of hanging', async () => {
		await expect(settleWithin(new Promise(() => {}), 5)).resolves.toEqual({ settled: false });
	});

	it('treats a rejection as settled, never throwing', async () => {
		await expect(settleWithin(Promise.reject(new Error('x')), 1000)).resolves.toEqual({
			settled: true,
			value: undefined
		});
	});
});
