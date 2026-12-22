import { describe, expect, it } from 'vitest';
import {
	FLIGHT_CEILING_MS,
	FLIGHT_MIN_FRAMES,
	INTRO_CEILING_MS,
	INTRO_FRAME_BUDGET,
	INTRO_STALL_MS,
	INTRO_WALL_MS,
	flightWait,
	introWait,
	withTimeout
} from './intro-wait.ts';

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

describe('flightWait', () => {
	const at = (elapsedMs: number, frames: number, msSinceLastFrame = 500) =>
		flightWait({ elapsedMs, frames, msSinceLastFrame }, 30_000);

	it('flies for at least the asked time, even with frames to spare', () => {
		expect(at(10_000, 600)).toBe('wait');
		expect(at(30_000, 600)).toBe('done');
	});

	it('keeps flying on a slow renderer until it has drawn enough frames (#134 review)', () => {
		// ~0.6 fps: 30 s gives 18 frames, which used to fail as "stalled".
		expect(at(30_000, 18, 1_700)).toBe('wait');
		expect(at(52_000, FLIGHT_MIN_FRAMES, 1_700)).toBe('done');
	});

	it('fails when frames stop arriving', () => {
		expect(at(40_000, 10, INTRO_STALL_MS)).toBe('fail');
	});

	it('fails at its ceiling', () => {
		expect(at(FLIGHT_CEILING_MS, 20)).toBe('fail');
	});

	it('a long BOOT_FLIGHT_MS can still finish', () => {
		const long = FLIGHT_CEILING_MS + 30_000;
		expect(flightWait({ elapsedMs: long, frames: 900, msSinceLastFrame: 16 }, long)).toBe('done');
	});
});

describe('withTimeout', () => {
	it('passes a value through', async () => {
		await expect(withTimeout(Promise.resolve(7), 50, 'probe')).resolves.toBe(7);
	});

	it('rejects a call that never answers, so a frozen page cannot hang the job', async () => {
		await expect(withTimeout(new Promise(() => {}), 20, 'probe')).rejects.toThrow(
			/probe did not answer within/
		);
	});

	it('the worst case fits inside the release job with room for setup', () => {
		const worst = 2 * 120_000 + INTRO_CEILING_MS + 2 * FLIGHT_CEILING_MS;
		expect(worst).toBeLessThanOrEqual(12 * 60_000);
	});
});
