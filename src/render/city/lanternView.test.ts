import { describe, expect, it } from 'vitest';
import type { Placement } from '../../core/city/dressing';
import { placementMatrix } from './kitView';
import { swungMatrix } from './lanternView';

const p: Placement = {
	item: 'jsprops/lantern',
	x: 10,
	y: 2.3,
	z: -4,
	yaw: 0.7,
	scale: 1,
	prop: -1
};
const height = 1.14;
const hook = { x: p.x, y: p.y + height, z: p.z };

/** A local point through slot 0 of a row-major instance matrix. */
const apply = (m: Float32Array, [x, y, z]: readonly number[]) => [
	x! * m[0]! + y! * m[4]! + z! * m[8]! + m[12]!,
	x! * m[1]! + y! * m[5]! + z! * m[9]! + m[13]!,
	x! * m[2]! + y! * m[6]! + z! * m[10]! + m[14]!
];

describe('a swinging lantern’s matrix (#1056)', () => {
	it('is the placement’s own at rest', () => {
		const a = new Float32Array(16),
			b = new Float32Array(16);
		swungMatrix(a, 0, p, hook, height, 0, 0);
		placementMatrix(b, 0, p);
		for (let i = 0; i < 16; i++) expect(a[i]).toBeCloseTo(b[i]!, 5);
	});

	it('swings about its hook, its foot out toward the tilt', () => {
		const m = new Float32Array(16);
		const angle = 0.2;
		swungMatrix(m, 0, p, hook, height, angle, 0);
		const top = apply(m, [0, height, 0]);
		expect(top[0]).toBeCloseTo(hook.x, 5);
		expect(top[1]).toBeCloseTo(hook.y, 5);
		expect(top[2]).toBeCloseTo(hook.z, 5);
		const foot = apply(m, [0, 0, 0]);
		expect(foot[0]! - hook.x).toBeCloseTo(height * Math.sin(angle), 5);
		expect(foot[1]! - hook.y).toBeCloseTo(-height * Math.cos(angle), 5);
		expect(foot[2]).toBeCloseTo(hook.z, 5);
	});

	it('keeps the lantern its own size', () => {
		const m = new Float32Array(16);
		swungMatrix(m, 0, p, hook, height, 0.1, -0.15);
		for (const r of [0, 4, 8]) expect(Math.hypot(m[r]!, m[r + 1]!, m[r + 2]!)).toBeCloseTo(1, 5);
	});
});
