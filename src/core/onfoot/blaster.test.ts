import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { BLASTER, createBlaster, stepBlaster, type Blaster } from './blaster';

/** `ticks` steps, the button pressed on those `on` says; the shots, the cues and what is left. */
function play(b: Blaster, ticks: number, on: (t: number) => boolean, ready = true) {
	const shots: number[] = [];
	const cues: string[] = [];
	for (let t = 0; t < ticks; t++) {
		const step = stepBlaster(b, on(t), ready, STEP_MS);
		b = step.blaster;
		if (step.fires) shots.push(t);
		if (step.cue) cues.push(step.cue);
	}
	return { b, shots, cues };
}

/** Pressed as fast as it fires, a press every `n` ticks. */
const every = (n: number) => (t: number) => t % n === 0;
const GAP = Math.ceil(BLASTER.gapMs / STEP_MS) + 1;

describe('the hand blaster (#2896)', () => {
	it('fires once a press, and no faster than its gap', () => {
		expect(play(createBlaster(), 60, (t) => t === 0).shots).toEqual([0]);
		// Hammered every other tick, the shots keep their distance.
		const { shots } = play(createBlaster(), 60, every(2));
		expect(shots.length).toBeGreaterThan(2);
		for (let i = 1; i < shots.length; i++)
			expect((shots[i]! - shots[i - 1]!) * STEP_MS).toBeGreaterThanOrEqual(BLASTER.gapMs - 1e-6);
	});

	it('overheats after a handful of shots, says so once, and answers a press with a dry click', () => {
		const { shots, cues, b } = play(createBlaster(), GAP * (BLASTER.gun.base + 3), every(GAP));
		expect(shots).toHaveLength(BLASTER.gun.base);
		expect(cues).toEqual(['overheat', 'dry', 'dry', 'dry']);
		expect(b.gunLocked).toBe(true);
	});

	it('fires again only once it has cooled whole', () => {
		const hot = play(createBlaster(), GAP * BLASTER.gun.base, every(GAP)).b;
		expect(hot.gunLocked).toBe(true);
		const whole =
			BLASTER.gun.refillDelayMs + (BLASTER.gun.base / BLASTER.gun.refillPerSecond) * 1000;
		const ticks = Math.ceil(whole / STEP_MS) + 1;
		const half = play(hot, Math.floor(ticks / 2), () => false).b;
		expect(play(half, 1, () => true).shots).toEqual([]);
		const cool = play(hot, ticks, () => false).b;
		expect(cool.gun.level).toBe(BLASTER.gun.base);
		expect(play(cool, 1, () => true).shots).toEqual([0]);
	});

	it('does nothing while the pilot has no hand for it, and cools on', () => {
		const warm = play(createBlaster(), 1, () => true).b;
		expect(warm.gun.level).toBeLessThan(BLASTER.gun.base);
		const { shots, b } = play(warm, 240, every(GAP), false);
		expect(shots).toEqual([]);
		expect(b.gun.level).toBe(BLASTER.gun.base);
	});
});
