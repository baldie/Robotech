import { describe, expect, it } from 'vitest';
import { INTRO_FRAME_BUDGET, INTRO_STALL_MS, INTRO_WALL_MS, introWait } from './intro-wait.ts';

// Measured on the #130 build: the intro needs 42 frames from the launch press
// to free flight, because the game advances at most 250 ms of sim per frame.
const INTRO_FRAMES_AT_CLAMP = 42;

describe('introWait', () => {
	it('keeps waiting while frames arrive and the budget is not spent', () => {
		expect(introWait({ elapsedMs: 10_000, frames: 10, msSinceLastFrame: 500 })).toBe('wait');
	});

	it('gives a slow software renderer the frames the intro needs (#130)', () => {
		// The GitHub runner at ~0.6 fps: 42 frames take about 70 s.
		expect(
			introWait({ elapsedMs: 70_000, frames: INTRO_FRAMES_AT_CLAMP - 1, msSinceLastFrame: 1_700 })
		).toBe('wait');
		expect(INTRO_FRAME_BUDGET).toBeGreaterThanOrEqual(2 * INTRO_FRAMES_AT_CLAMP);
	});

	it('still fails a fast machine that renders but never reaches flight', () => {
		expect(introWait({ elapsedMs: INTRO_WALL_MS + 1, frames: 3_000, msSinceLastFrame: 16 })).toBe(
			'fail'
		);
	});

	it('fails a slow machine once the frame budget is spent too', () => {
		expect(
			introWait({ elapsedMs: INTRO_WALL_MS + 1, frames: INTRO_FRAME_BUDGET, msSinceLastFrame: 900 })
		).toBe('fail');
	});

	it('fails when frames stop arriving, however early', () => {
		expect(
			introWait({ elapsedMs: 5_000 + INTRO_STALL_MS, frames: 4, msSinceLastFrame: INTRO_STALL_MS })
		).toBe('fail');
	});

	it('has a hard ceiling under the 15-minute release job', () => {
		expect(introWait({ elapsedMs: 8 * 60_000, frames: 50, msSinceLastFrame: 1_000 })).toBe('fail');
	});
});
