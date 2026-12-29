import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import type { CameraZoom } from '../camera/zoom';
import { box } from '../collision/proxy';
import { BLASTER, createBlaster, stepBlaster, traceBlaster, type Blaster } from './blaster';
import { footCamera } from './camera';
import { createPilot, PILOT } from './pilot';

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

it('shoots along the camera’s line with a closed doorway behind the pilot (#3288)', () => {
	// The pilot's back to a doorway, a wall ahead.
	const pilot = { ...createPilot({ x: 0, y: 0, z: 0.6 }, 0), pitch: 0 };
	const ahead = box({ x: 0, y: 2, z: 10 }, { x: 8, y: 2, z: 0.1 });
	const doorway = box({ x: 0, y: 1.1, z: 0 }, { x: 0.5, y: 1.1, z: 0.075 });
	const shoot = (doorways: readonly (typeof doorway)[]) =>
		traceBlaster(pilot, PILOT, { near: () => [ahead] }, null, null, [], 1, BLASTER, doorways).to;
	const { eye } = footCamera(pilot, null, 0, PILOT, [ahead], [doorway]);
	expect(eye.z).toBeGreaterThan(0);
	expect(shoot([doorway]).x).toBeCloseTo(eye.x, 1);
	expect(shoot([doorway]).y).toBeCloseTo(eye.y, 1);
	// Untold of it, the round would land wide of the reticle.
	expect(shoot([]).x - eye.x).toBeGreaterThan(0.4);
});

describe('the camera’s zoom (#3396)', () => {
	const pilot = { ...createPilot({ x: 0, y: 0, z: 0 }, 0), pitch: 0 };
	const ahead = box({ x: 0, y: 2, z: 8 }, { x: 8, y: 2, z: 0.1 });
	/** A world that gives only what is in reach, as the city's does (core/onfoot/world `near`). */
	const world = (...boxes: (typeof ahead)[]) => ({
		near: (x: number, z: number, reach: number) =>
			boxes.filter(
				(b) =>
					Math.abs(b.center.x - x) <= b.half.x + reach &&
					Math.abs(b.center.z - z) <= b.half.z + reach
			)
	});
	const shoot = (zoom: CameraZoom | undefined, ...boxes: (typeof ahead)[]) =>
		traceBlaster(pilot, PILOT, world(...boxes), null, null, [], 1, BLASTER, [], zoom).to;

	it('traces from the pilot’s head in first person so shots land on the centred reticle', () => {
		const to = shoot({ scale: 0.5, firstPerson: true }, ahead);
		expect(to.x).toBeCloseTo(0, 2);
		expect(to.y).toBeCloseTo(PILOT.height - 0.12, 2);
	});

	it.each([
		['far', 1.5, 3.8],
		['near', 0.5, 2.2]
	])('zoomed %s with a wall behind, the round lands under the reticle', (_, scale, d) => {
		const behind = box({ x: 0, y: 2, z: -d - 0.5 }, { x: 8, y: 2, z: 0.5 });
		const zoom = { scale, firstPerson: false };
		const { eye } = footCamera(pilot, null, 0, PILOT, [ahead, behind], [], 0, zoom);
		const to = shoot(zoom, ahead, behind);
		expect(to.x).toBeCloseTo(eye.x, 3);
		expect(to.y).toBeCloseTo(eye.y, 3);
		// The default camera's line is another.
		expect(Math.abs(shoot(undefined, ahead, behind).x - eye.x)).toBeGreaterThan(0.02);
	});
});
