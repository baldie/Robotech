import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import {
	addEmitter,
	createSmokeSystem,
	newSprite,
	prewarm,
	sample,
	SPRITE_STRIDE,
	stepSmoke,
	trail,
	writeSprites,
	type SmokeSpec
} from './system';

const SPEC: SmokeSpec = {
	life: [4, 4],
	size: [1, 6],
	sizeJitter: [1, 1],
	rise: 3,
	scatter: 0,
	drag: 1,
	spread: 0,
	wind: [0.5, 0],
	spin: 0.4,
	alpha: 0.8,
	fadeIn: 0.1,
	fadeOut: 0.6,
	tone: [1, 0],
	flame: false
};

const system = (capacity = 64) => createSmokeSystem(capacity, seeded(402));

/** Steps the system from `from` to `to` seconds in 60 Hz frames. */
function run(sys: ReturnType<typeof system>, from: number, to: number) {
	for (let t = from + 1 / 60; t <= to + 1e-9; t += 1 / 60) stepSmoke(sys, t, 1 / 60);
}

describe('a smoke puff’s life (#402)', () => {
	it('is born small and faint at its source, grows, rises, drifts, turns and fades, then dies', () => {
		const sys = system();
		const e = addEmitter(sys, SPEC, { at: { x: 10, y: 2, z: -5 }, cap: 4 });
		const slot = sys.free[sys.freeCount - 1]!;
		trail(sys, e, { x: 10, y: 2, z: -5 }, 0);
		expect(sys.liveCount).toBe(1);
		const at = (t: number) => ({ ...sample(sys, slot, t, newSprite()) });
		const birth = at(0),
			young = at(0.4),
			mid = at(2),
			old = at(3.9);
		// Born where its source is, small and not yet seen.
		expect(birth.x).toBeCloseTo(10);
		expect(birth.y).toBeCloseTo(2);
		expect(birth.radius).toBeCloseTo(1);
		expect(birth.alpha).toBe(0);
		// Fades in, holds, fades out.
		expect(young.alpha).toBeCloseTo(SPEC.alpha);
		expect(old.alpha).toBeLessThan(0.1 * SPEC.alpha);
		// Grows, rises and drifts downwind all along.
		expect(mid.radius).toBeGreaterThan(birth.radius * 3);
		expect(old.radius).toBeGreaterThan(mid.radius);
		expect(mid.y).toBeGreaterThan(birth.y + 2);
		expect(old.y).toBeGreaterThan(mid.y);
		expect(mid.x).toBeGreaterThan(birth.x + 0.9);
		// Turns, and lightens with age.
		expect(mid.rotation).not.toBeCloseTo(birth.rotation);
		expect(mid.tone).toBeLessThan(birth.tone);
		// Dead after its life: its slot is free again.
		stepSmoke(sys, 4.01, 0.01);
		expect(sys.liveCount).toBe(0);
		expect(e.live).toBe(0);
		expect(sys.freeCount).toBe(sys.capacity);
	});

	it('moves frame to frame: a steady source never stands still', () => {
		const sys = system();
		const e = addEmitter(sys, SPEC, { at: { x: 0, y: 0, z: 0 }, cap: 20, rate: 4 });
		prewarm(sys, e, 0);
		const slots = Array.from(sys.live.subarray(0, sys.liveCount));
		expect(slots.length).toBeGreaterThan(10);
		const moved = slots.filter((slot) => {
			const a = sample(sys, slot, 0, newSprite()),
				b = sample(sys, slot, 1, newSprite());
			return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 0.5;
		});
		expect(moved).toHaveLength(slots.length);
	});
});

describe('the smoke pool’s caps (#402)', () => {
	it('never lets an emitter past its cap, however fast it is asked', () => {
		const sys = system(64);
		const e = addEmitter(sys, SPEC, { at: { x: 0, y: 0, z: 0 }, cap: 10, rate: 500 });
		run(sys, 0, 1);
		expect(e.live).toBe(10);
		expect(sys.liveCount).toBe(10);
	});

	it('never lets the pool past its capacity over every emitter', () => {
		const sys = system(16);
		const a = addEmitter(sys, SPEC, { at: { x: 0, y: 0, z: 0 }, cap: 12, rate: 100 });
		const b = addEmitter(sys, SPEC, { at: { x: 9, y: 0, z: 0 }, cap: 12, rate: 100 });
		run(sys, 0, 1);
		expect(sys.liveCount).toBe(16);
		expect(a.live + b.live).toBe(16);
		expect(sys.freeCount).toBe(0);
	});

	it('reuses its slots: thousands of births in a pool of a few', () => {
		const sys = system(8);
		const e = addEmitter(sys, SPEC, { at: { x: 0, y: 0, z: 0 }, cap: 8, rate: 1.9 });
		const data = sys.data;
		run(sys, 0, 600);
		expect(sys.births).toBeGreaterThan(1000);
		expect(sys.data).toBe(data);
		expect(sys.liveCount + sys.freeCount).toBe(8);
		expect(e.live).toBeLessThanOrEqual(8);
		// Every live slot is a real one, and none is listed twice.
		const live = Array.from(sys.live.subarray(0, sys.liveCount));
		const free = Array.from(sys.free.subarray(0, sys.freeCount));
		expect(new Set([...live, ...free]).size).toBe(8);
	});

	it('lays a trail by distance, as #390’s wounded intruder needs', () => {
		const sys = system(32);
		const e = addEmitter(sys, SPEC, { at: { x: 0, y: 0, z: 0 }, cap: 32, spacing: 10 });
		let laid = 0;
		for (let i = 0; i <= 100; i++) if (trail(sys, e, { x: i, y: 0, z: 0 }, i / 100)) laid++;
		expect(laid).toBe(11);
		e.on = false;
		run(sys, 1, 10);
		expect(sys.liveCount).toBe(0);
	});
});

describe('the sprites (#402)', () => {
	it('come out farthest first, so laid-over puffs blend in order', () => {
		const sys = system(64);
		const e = addEmitter(sys, SPEC, { at: { x: 0, y: 0, z: 0 }, cap: 40, rate: 10 });
		prewarm(sys, e, 0);
		const out = new Float32Array(64 * SPRITE_STRIDE);
		const eye = { x: 3, y: 1, z: -20 };
		const n = writeSprites(sys, 0, eye, out);
		expect(n).toBe(sys.liveCount);
		const d = (i: number) =>
			Math.hypot(
				out[i * SPRITE_STRIDE]! - eye.x,
				out[i * SPRITE_STRIDE + 1]! - eye.y,
				out[i * SPRITE_STRIDE + 2]! - eye.z
			);
		for (let i = 1; i < n; i++) expect(d(i)).toBeLessThanOrEqual(d(i - 1) + 1);
	});
});
