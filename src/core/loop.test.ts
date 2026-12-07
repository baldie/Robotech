import { describe, expect, it } from 'vitest';
import { advance, createAccumulator, frameDelta, MAX_FRAME_MS, STEP_MS } from './loop';

describe('advance', () => {
	it('produces no steps until a full step has accumulated', () => {
		const a = advance(createAccumulator(), STEP_MS / 2);
		expect(a.steps).toBe(0);
		expect(a.carry).toBeCloseTo(STEP_MS / 2);
	});

	it('carries the remainder into the next frame', () => {
		const first = advance(createAccumulator(), STEP_MS * 0.75);
		const second = advance(first, STEP_MS * 0.75);
		expect(second.steps).toBe(1);
		expect(second.carry).toBeCloseTo(STEP_MS * 0.5);
	});

	it('runs several steps for a long frame', () => {
		expect(advance(createAccumulator(), STEP_MS * 3).steps).toBe(3);
	});

	it('keeps drift bounded, and does not accumulate it', () => {
		// Exact equality is not achievable: carry is a float, so a run that lands
		// on a step boundary can finish a fraction short of it. What matters is
		// that the error stays within one step no matter how long the session
		// runs - verified here at 600 frames and at 100k (about half an hour).
		const run = (frames: number, deltaMs: number) => {
			let acc = createAccumulator();
			let steps = 0;
			for (let i = 0; i < frames; i += 1) {
				acc = advance(acc, deltaMs);
				steps += acc.steps;
			}
			return steps - Math.floor((frames * deltaMs) / STEP_MS);
		};

		for (const deltaMs of [17, 16.7, 8.333]) {
			expect(Math.abs(run(600, deltaMs))).toBeLessThanOrEqual(1);
			expect(Math.abs(run(100_000, deltaMs))).toBeLessThanOrEqual(1);
		}
	});

	it('clamps a backgrounded tab instead of trying to catch up', () => {
		const a = advance(createAccumulator(), 60_000);
		expect(a.clamped).toBe(true);
		expect(a.steps).toBe(Math.floor(MAX_FRAME_MS / STEP_MS));
	});

	it('ignores zero, negative and non-finite deltas', () => {
		const start = advance(createAccumulator(), STEP_MS * 0.5);
		for (const bad of [0, -16, Number.NaN, Number.POSITIVE_INFINITY]) {
			const a = advance(start, bad);
			expect(a.steps).toBe(0);
			expect(a.carry).toBeCloseTo(start.carry);
		}
	});
});

describe('frameDelta: the pause (#128)', () => {
	it('feeds the sim no time while paused or after a discard, and the frame time otherwise', () => {
		expect(frameDelta(16, { paused: false, discard: false })).toBe(16);
		expect(frameDelta(16, { paused: true, discard: false })).toBe(0);
		expect(frameDelta(16, { paused: false, discard: true })).toBe(0);
	});
	it('so a paused frame runs no flight steps, however long it lasts', () => {
		let acc = createAccumulator();
		for (let i = 0; i < 120; i++) {
			acc = advance(acc, frameDelta(100, { paused: true, discard: false }));
			expect(acc.steps).toBe(0);
		}
	});
});
