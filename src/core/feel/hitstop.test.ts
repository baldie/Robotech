import { describe, expect, it } from 'vitest';
import { hitStrength } from '../collision/shield';
import {
	createHitStop,
	defaultHitStopTuning,
	hitStopCatchUp,
	hitStopFlash,
	hitStopFrozen,
	isHardHit,
	screenFrame,
	startHitStop,
	tickHitStop,
	type HitStop
} from './hitstop';

const tuning = defaultHitStopTuning;
const FRAME = 1000 / 60;
const hard = { strength: 1 };
const light = { strength: hitStrength(10) };

/** Runs frames of `ms` and records whether each was frozen and flashed. */
function frames(stop: HitStop, count: number, ms = FRAME) {
	const out: { frozen: boolean; flash: boolean }[] = [];
	for (let i = 0; i < count; i++) {
		stop = tickHitStop(stop, ms);
		out.push({ frozen: hitStopFrozen(stop), flash: hitStopFlash(stop) });
	}
	return { stop, out };
}

describe('the hard-graze threshold', () => {
	it('is a hit strength from #284/#227, met only by a near-head-on hit', () => {
		expect(isHardHit(hitStrength(200), tuning)).toBe(true);
		expect(isHardHit(hitStrength(90), tuning)).toBe(true);
		expect(isHardHit(hitStrength(80), tuning)).toBe(false);
		// A glancing scrape (strength 0.35) never freezes.
		expect(isHardHit(hitStrength(0), tuning)).toBe(false);
	});

	it('does not start on a light graze', () => {
		const stop = startHitStop(createHitStop(), light, tuning, false);
		expect(stop).toEqual(createHitStop());
		expect(hitStopFlash(stop)).toBe(false);
		expect(frames(stop, 1).out[0]!.frozen).toBe(false);
	});

	it('is not frozen before any hit', () => {
		expect(frames(createHitStop(), 3).out.every((f) => !f.frozen && !f.flash)).toBe(true);
	});
});

describe('the freeze', () => {
	it('holds the sim about 50 ms, three frames at 60 Hz, then lets it run', () => {
		const stop = startHitStop(createHitStop(), hard, tuning, false);
		const { out } = frames(stop, 5);
		expect(out.map((f) => f.frozen)).toEqual([true, true, true, false, false]);
	});

	it('keeps the same length at 120 Hz and 30 Hz', () => {
		const stop = startHitStop(createHitStop(), hard, tuning, false);
		const fast = frames(stop, 8, FRAME / 2).out.filter((f) => f.frozen).length;
		expect(fast * (FRAME / 2)).toBeCloseTo(50, 0);
		// At 30 Hz one frame is already 33 ms: one frozen frame, not two.
		const slow = frames(stop, 4, FRAME * 2).out.filter((f) => f.frozen).length;
		expect(slow).toBe(1);
	});

	it('is in the brief’s 50-80 ms window, counting the hit frame held on screen', () => {
		expect(tuning.freezeMs).toBeGreaterThanOrEqual(50);
		expect(tuning.freezeMs + FRAME).toBeLessThanOrEqual(80);
	});

	it('gives the time back as nothing: the first frame after runs at the frame’s own delta', () => {
		// No catch-up: the frozen frames are simply not simulated, so input
		// sampled after the freeze is acted on at once.
		const stop = startHitStop(createHitStop(), hard, tuning, false);
		const { stop: after } = frames(stop, 3);
		expect(hitStopFrozen(tickHitStop(after, FRAME))).toBe(false);
	});
});

describe('the impact frame', () => {
	it('shows on the hit frame and the next, two frames at 60 Hz', () => {
		const stop = startHitStop(createHitStop(), hard, tuning, false);
		expect(hitStopFlash(stop)).toBe(true);
		expect(frames(stop, 4).out.map((f) => f.flash)).toEqual([true, false, false, false]);
	});
});

describe('the cooldown', () => {
	it('allows no second freeze within 600 ms of the first, however hard', () => {
		let stop = startHitStop(createHitStop(), hard, tuning, false);
		stop = frames(stop, 30).stop; // 500 ms
		const again = startHitStop(stop, hard, tuning, false);
		expect(again).toBe(stop);
		expect(hitStopFlash(again)).toBe(false);
	});

	it('allows the next once the cooldown has passed', () => {
		let stop = startHitStop(createHitStop(), hard, tuning, false);
		stop = frames(stop, 37).stop; // 616 ms
		const again = startHitStop(stop, hard, tuning, false);
		expect(hitStopFlash(again)).toBe(true);
		expect(frames(again, 1).out[0]!.frozen).toBe(true);
	});

	it('is long enough that the shield’s 250 ms debounce cannot strobe it', () => {
		expect(tuning.cooldownMs).toBeGreaterThanOrEqual(600);
	});
});

describe('reduced motion', () => {
	it('skips the flash and keeps a shorter freeze', () => {
		const stop = startHitStop(createHitStop(), hard, tuning, true);
		expect(hitStopFlash(stop)).toBe(false);
		const { out } = frames(stop, 4);
		expect(out.every((f) => !f.flash)).toBe(true);
		const frozen = out.filter((f) => f.frozen).length;
		expect(frozen).toBeGreaterThan(0);
		expect(frozen).toBeLessThan(3);
	});
});

describe('the view catches up after the held frame (#1604)', () => {
	it('holds the frame for the freeze, then eases back onto the sim over a few frames, no jump', () => {
		let stop = startHitStop(createHitStop(), hard, tuning, false);
		const weights: number[] = [];
		for (let i = 0; i < 12; i++) {
			stop = tickHitStop(stop, FRAME);
			if (!hitStopFrozen(stop)) weights.push(hitStopCatchUp(stop));
		}
		// The first frame drawn after the hold is most of the way still on the held view…
		expect(weights[0]).toBeGreaterThan(0.5);
		expect(weights[0]).toBeLessThan(1);
		// …and each one after nearer the live view, until it is there.
		for (let i = 1; i < weights.length; i++)
			expect(weights[i]).toBeLessThanOrEqual(weights[i - 1]!);
		expect(weights.filter((w) => w > 0).length).toBeGreaterThanOrEqual(3);
		expect(weights.at(-1)).toBe(0);
		expect(tuning.catchUpMs).toBeGreaterThan(0);
	});

	it('is nothing before any stop, nor under reduced motion past its shorter freeze', () => {
		expect(hitStopCatchUp(createHitStop())).toBe(0);
		let stop = startHitStop(createHitStop(), hard, tuning, true);
		stop = tickHitStop(stop, tuning.reducedFreezeMs + tuning.catchUpMs + 1);
		expect(hitStopCatchUp(stop)).toBe(0);
	});
});

describe('one screen frame: the held frame and the sim’s time (#1604)', () => {
	const flags = { paused: false, held: false, discard: false };

	it('holds the screen and still gives the sim the whole frame time', () => {
		const stop = startHitStop(createHitStop(), hard, tuning, false);
		const frame = screenFrame(stop, FRAME, flags);
		expect(frame.holdFrame).toBe(true);
		expect(frame.frozen).toBe(true);
		expect(frame.simMs).toBe(FRAME);
		expect(frame.stop).toEqual(tickHitStop(stop, FRAME));
	});

	it('gives the sim nothing only for the pause, the bench’s hold or the frame after a suspend', () => {
		const idle = createHitStop();
		expect(screenFrame(idle, FRAME, flags)).toMatchObject({
			holdFrame: false,
			frozen: false,
			simMs: FRAME
		});
		expect(screenFrame(idle, FRAME, { ...flags, paused: true }).simMs).toBe(0);
		expect(screenFrame(idle, FRAME, { ...flags, discard: true }).simMs).toBe(0);
		const held = screenFrame(idle, FRAME, { ...flags, held: true });
		expect(held).toMatchObject({ holdFrame: false, frozen: true, simMs: 0 });
	});
});
