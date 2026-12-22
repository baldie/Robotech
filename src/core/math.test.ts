import { describe, expect, it } from 'vitest';
import {
	EPSILON_MS,
	add,
	approach,
	clamp,
	cross,
	decay,
	dot,
	length,
	multiply,
	normalizeQuat,
	rotateVector,
	scale,
	smoothstep,
	sub,
	type Quat
} from './math';

const a = { x: 1, y: -2, z: 3 };
const b = { x: -4, y: 5, z: 0.5 };

describe('vectors', () => {
	it('adds, subtracts, scales and measures', () => {
		expect(add(a, b)).toEqual({ x: -3, y: 3, z: 3.5 });
		expect(sub(a, b)).toEqual({ x: 5, y: -7, z: 2.5 });
		expect(scale(a, 2)).toEqual({ x: 2, y: -4, z: 6 });
		expect(dot(a, b)).toBe(-4 - 10 + 1.5);
		expect(length({ x: 3, y: 4, z: 12 })).toBe(13);
	});

	it('crosses right-handed, perpendicular to both', () => {
		expect(cross({ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 })).toEqual({ x: 0, y: 0, z: 1 });
		const c = cross(a, b);
		expect(dot(c, a)).toBeCloseTo(0, 12);
		expect(dot(c, b)).toBeCloseTo(0, 12);
	});
});

describe('quaternions', () => {
	const about = (axis: 'x' | 'y' | 'z', angle: number): Quat => ({
		x: 0,
		y: 0,
		z: 0,
		[axis]: Math.sin(angle / 2),
		w: Math.cos(angle / 2)
	});

	it('rotates a vector: a quarter turn about Y takes +Z to +X', () => {
		const v = rotateVector(about('y', Math.PI / 2), { x: 0, y: 0, z: 1 });
		expect(v.x).toBeCloseTo(1, 12);
		expect(v.y).toBeCloseTo(0, 12);
		expect(v.z).toBeCloseTo(0, 12);
	});

	it('multiplies so that a * b applies b first, then a', () => {
		const yaw = about('y', Math.PI / 2);
		const pitch = about('x', Math.PI / 2);
		const v = { x: 0, y: 0, z: 1 };
		const composed = rotateVector(multiply(yaw, pitch), v);
		const stepwise = rotateVector(yaw, rotateVector(pitch, v));
		expect(composed.x).toBeCloseTo(stepwise.x, 12);
		expect(composed.y).toBeCloseTo(stepwise.y, 12);
		expect(composed.z).toBeCloseTo(stepwise.z, 12);
	});

	it('normalises to unit length', () => {
		const q = normalizeQuat({ x: 1, y: 2, z: 2, w: 4 });
		expect(Math.hypot(q.x, q.y, q.z, q.w)).toBeCloseTo(1, 15);
		expect(q).toEqual({ x: 0.2, y: 0.4, z: 0.4, w: 0.8 });
	});
});

describe('scalars', () => {
	it('clamps into the range', () => {
		expect(clamp(-2, -1, 1)).toBe(-1);
		expect(clamp(0.25, 0, 1)).toBe(0.25);
		expect(clamp(7, 0, 1)).toBe(1);
	});

	it('smoothsteps from 0 to 1 between the edges, flat outside them', () => {
		expect(smoothstep(2, 4, 1)).toBe(0);
		expect(smoothstep(2, 4, 3)).toBe(0.5);
		expect(smoothstep(2, 4, 9)).toBe(1);
		expect(smoothstep(0, 1, 0.25)).toBe(0.25 * 0.25 * 2.5);
	});

	it('keeps a phase slack far below one simulation step', () => {
		expect(EPSILON_MS).toBeGreaterThan(0);
		expect(EPSILON_MS).toBeLessThan(1e-3);
	});
});

describe('exponential easing', () => {
	it('approaches a target by 1 - 1/e per time constant, and snaps with no time constant', () => {
		expect(approach(0, 10, 200, 0.2)).toBeCloseTo(10 * (1 - Math.exp(-1)), 12);
		expect(approach(3, 10, 16, 0)).toBe(10);
		expect(approach(3, 10, 0, 0.2)).toBe(3);
	});

	it('approaches the same in one step or many', () => {
		let split = 0;
		for (let i = 0; i < 8; i++) split = approach(split, 1, 2, 0.05);
		expect(split).toBeCloseTo(approach(0, 1, 16, 0.05), 12);
	});

	it('decays to 1/e per time constant, and to nothing with no time constant', () => {
		expect(decay(220, 0.22)).toBe(Math.exp(-1));
		expect(decay(0, 0.22)).toBe(1);
		expect(decay(16, 0)).toBe(0);
		expect(decay(16, -1)).toBe(0);
	});

	it('agrees between the two forms up to rounding', () => {
		const gap = 1 - decay(37, 0.13);
		expect(approach(0, 1, 37, 0.13)).toBeCloseTo(gap, 14);
	});
});
