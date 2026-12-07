import { describe, expect, it } from 'vitest';
import {
	DEFAULT_MOTES,
	MAX_MOTES,
	MOTES,
	createMoteMotion,
	cutMoteMotion,
	generateMotes,
	moteCount,
	moteFade,
	pickMotes,
	speedFade,
	stepMoteMotion,
	wrapAround
} from './field';

describe('pickMotes', () => {
	it('defaults to the best guess and reads ?motes=', () => {
		expect(pickMotes('')).toBe(MOTES[DEFAULT_MOTES]);
		expect(pickMotes('?motes=a')).toBe(MOTES.a);
		expect(pickMotes('?motes=B')).toBe(MOTES.b);
		expect(pickMotes('?motes=off')).toBeNull();
		expect(pickMotes('?motes=nonsense')).toBe(MOTES[DEFAULT_MOTES]);
	});

	it('keeps every look inside one 16-bit-indexed draw and fading before its wrap', () => {
		for (const spec of Object.values(MOTES)) {
			expect(spec.count).toBeLessThanOrEqual(MAX_MOTES);
			// The far fade must be done by the box's inscribed sphere, or a wrap pops.
			expect(spec.far[1]).toBeLessThanOrEqual(spec.box / 2);
			expect(spec.near[0]).toBeLessThan(spec.near[1]);
			expect(spec.near[1]).toBeLessThan(spec.far[0]);
		}
	});
});

describe('moteCount', () => {
	it('halves on a low-power device and again for reduced motion', () => {
		const spec = MOTES.a;
		expect(moteCount(spec, { lowPower: false, reducedMotion: false })).toBe(spec.count);
		expect(moteCount(spec, { lowPower: true, reducedMotion: false })).toBe(
			Math.round(spec.count / 2)
		);
		expect(moteCount(spec, { lowPower: true, reducedMotion: true })).toBe(
			Math.round(spec.count / 4)
		);
	});
});

describe('wrapAround', () => {
	const box = 100;

	it('places every mote in the box centred on the eye', () => {
		const eye = { x: 1234.5, y: -987.25, z: 42 };
		for (const seed of [0, 0.01, 0.5, 0.999]) {
			const p = wrapAround({ x: seed, y: 1 - seed, z: seed / 2 }, eye, box);
			for (const axis of ['x', 'y', 'z'] as const) {
				expect(p[axis] - eye[axis]).toBeGreaterThanOrEqual(-box / 2);
				expect(p[axis] - eye[axis]).toBeLessThan(box / 2);
			}
		}
	});

	it('holds a mote still in the world while the eye moves, until it wraps', () => {
		const seed = { x: 0.3, y: 0.6, z: 0.9 };
		const before = wrapAround(seed, { x: 0, y: 0, z: 0 }, box);
		const after = wrapAround(seed, { x: 5, y: -3, z: 7 }, box);
		expect(after.x).toBeCloseTo(before.x);
		expect(after.y).toBeCloseTo(before.y);
		expect(after.z).toBeCloseTo(before.z);
	});

	it('recycles a mote the eye leaves behind to the far side, one box ahead', () => {
		const seed = { x: 0.5, y: 0.5, z: 0.5 };
		const at = wrapAround(seed, { x: 0, y: 0, z: 0 }, box);
		// Fly +z far enough that the mote falls out of the back of the box.
		const eye = { x: 0, y: 0, z: at.z + box / 2 + 1 };
		const later = wrapAround(seed, eye, box);
		expect(later.z).toBeCloseTo(at.z + box);
		expect(later.z - eye.z).toBeGreaterThan(0);
	});
});

describe('moteFade', () => {
	const spec = MOTES.a;

	it('is zero at the camera and at the edge of the box, full between', () => {
		expect(moteFade(0, spec)).toBe(0);
		expect(moteFade(spec.near[0], spec)).toBe(0);
		expect(moteFade((spec.near[1] + spec.far[0]) / 2, spec)).toBe(1);
		expect(moteFade(spec.far[1], spec)).toBe(0);
		expect(moteFade(spec.box, spec)).toBe(0);
	});

	it('ramps smoothly at both ends', () => {
		const near = moteFade((spec.near[0] + spec.near[1]) / 2, spec);
		const far = moteFade((spec.far[0] + spec.far[1]) / 2, spec);
		expect(near).toBeCloseTo(0.5);
		expect(far).toBeCloseTo(0.5);
	});
});

describe('speedFade', () => {
	it('hides the field when the camera stands still and shows it at idle throttle', () => {
		expect(speedFade(0)).toBe(0);
		expect(speedFade(40)).toBe(1);
		expect(speedFade(10)).toBeGreaterThan(0);
		expect(speedFade(10)).toBeLessThan(1);
	});
});

describe('stepMoteMotion', () => {
	it('starts at rest and settles on the eye velocity', () => {
		let motion = createMoteMotion();
		expect(motion.velocity).toEqual({ x: 0, y: 0, z: 0 });
		for (let i = 1; i <= 120; i++) {
			motion = stepMoteMotion(motion, { x: 0, y: 0, z: i * 2 }, 16);
		}
		// 2 m every 16 ms is 125 m/s.
		expect(motion.velocity.z).toBeCloseTo(125, 1);
		expect(motion.velocity.x).toBe(0);
	});

	it('holds its velocity through a paused frame, so the menu does not fade the field', () => {
		let motion = stepMoteMotion(createMoteMotion(), { x: 0, y: 0, z: 0 }, 16);
		for (let i = 1; i <= 60; i++) motion = stepMoteMotion(motion, { x: 0, y: 0, z: i * 2 }, 16);
		const before = { ...motion.velocity };
		// The game passes dt 0 while paused (core/loop frameDelta); the camera stands still.
		for (let i = 0; i < 120; i++) motion = stepMoteMotion(motion, { x: 0, y: 0, z: 120 }, 0);
		expect(motion.velocity).toEqual(before);
	});

	it('follows the eye through a zero-length frame without counting the move', () => {
		let motion = stepMoteMotion(createMoteMotion(), { x: 0, y: 0, z: 0 }, 16);
		motion = stepMoteMotion(motion, { x: 0, y: 0, z: 1 }, 16);
		const before = { ...motion.velocity };
		motion = stepMoteMotion(motion, { x: 0, y: 0, z: 500 }, 0);
		expect(motion.velocity).toEqual(before);
		expect(motion.eye).toEqual({ x: 0, y: 0, z: 500 });
		// The next real frame measures from where the eye now is, not across the jump.
		motion = stepMoteMotion(motion, { x: 0, y: 0, z: 500 }, 16);
		expect(motion.velocity.z).toBeLessThan(before.z);
	});

	it('cuts on a reset whatever the jump, at any frame rate', () => {
		for (const jump of [0.5, 5, 30, 5000]) {
			let motion = stepMoteMotion(createMoteMotion(), { x: 0, y: 0, z: 0 }, 4);
			for (let i = 1; i <= 60; i++) motion = stepMoteMotion(motion, { x: 0, y: 0, z: i }, 4);
			motion = cutMoteMotion(motion, { x: 0, y: 0, z: 60 + jump });
			expect(motion.velocity).toEqual({ x: 0, y: 0, z: 0 });
			expect(motion.eye).toEqual({ x: 0, y: 0, z: 60 + jump });
			// The frame after the cut measures from the new eye.
			motion = stepMoteMotion(motion, { x: 0, y: 0, z: 60 + jump }, 4);
			expect(motion.velocity).toEqual({ x: 0, y: 0, z: 0 });
		}
	});

	it('updates in place, so a frame allocates nothing', () => {
		const motion = createMoteMotion();
		const { eye, velocity } = motion;
		stepMoteMotion(motion, { x: 1, y: 2, z: 3 }, 16);
		expect(stepMoteMotion(motion, { x: 2, y: 2, z: 3 }, 16)).toBe(motion);
		expect(motion.eye).toBe(eye);
		expect(motion.velocity).toBe(velocity);
		expect(eye).toEqual({ x: 2, y: 2, z: 3 });
	});

	it('comes to rest when the eye stops', () => {
		let motion = stepMoteMotion(createMoteMotion(), { x: 0, y: 0, z: 0 }, 16);
		for (let i = 1; i <= 60; i++) motion = stepMoteMotion(motion, { x: 0, y: 0, z: i * 3 }, 16);
		for (let i = 0; i < 120; i++) motion = stepMoteMotion(motion, { x: 0, y: 0, z: 180 }, 16);
		expect(Math.abs(motion.velocity.z)).toBeLessThan(0.01);
	});
});

describe('generateMotes', () => {
	it('is seeded, unit-boxed and sized to the count', () => {
		const a = generateMotes(50, 9);
		const b = generateMotes(50, 9);
		expect(a.seeds).toEqual(b.seeds);
		expect(a.seeds.length).toBe(150);
		expect(a.brightness.length).toBe(50);
		for (const v of a.seeds) {
			expect(v).toBeGreaterThanOrEqual(0);
			expect(v).toBeLessThan(1);
		}
		for (const v of a.brightness) {
			expect(v).toBeGreaterThan(0);
			expect(v).toBeLessThanOrEqual(1);
		}
	});
});
