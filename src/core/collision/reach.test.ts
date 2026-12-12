import { describe, expect, it } from 'vitest';
import { rotateVector } from '../math';
import { box } from './proxy';
import { reachOf } from './reach';

/** The reach as the ground queries worked it out every call before #795. */
function fresh(b: ReturnType<typeof box>) {
	const along = (axis: { x: number; y: number; z: number }) => {
		const v = rotateVector(b.orientation, axis);
		return { x: Math.abs(v.x), y: Math.abs(v.y), z: Math.abs(v.z) };
	};
	const ax = along({ x: b.half.x, y: 0, z: 0 });
	const ay = along({ x: 0, y: b.half.y, z: 0 });
	const az = along({ x: 0, y: 0, z: b.half.z });
	return { x: ax.x + ay.x + az.x, y: ax.y + ay.y + az.y, z: ax.z + ay.z + az.z };
}

describe('reachOf', () => {
	const yawed = (a: number) => ({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) });
	it('is bit for bit the reach worked out fresh, turned or not', () => {
		for (const q of [yawed(0), yawed(0.7), yawed(2.1), { x: 0.2, y: 0.3, z: 0.1, w: 0.927 }]) {
			const b = box({ x: 3, y: 4, z: 5 }, { x: 6, y: 2, z: 9 }, q);
			const r = reachOf(b);
			const f = fresh(b);
			expect([r.x, r.y, r.z]).toEqual([f.x, f.y, f.z]);
		}
	});
	it('carries the yaw only for a box turned about +y alone', () => {
		const turn = 0.7;
		const r = reachOf(box({ x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 }, yawed(turn)));
		const t = 2 * Math.atan2(Math.sin(turn / 2), Math.cos(turn / 2));
		expect(r.yaw).toEqual({ cos: Math.cos(t), sin: Math.sin(t) });
		expect(
			reachOf(box({ x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 }, { x: 0.2, y: 0, z: 0, w: 0.98 })).yaw
		).toBeNull();
	});
	it('works a box out again when its size or turn changes', () => {
		const b = box({ x: 0, y: 0, z: 0 }, { x: 1, y: 2, z: 3 });
		expect(reachOf(b).y).toBe(2);
		b.half = { x: 1, y: 0.5, z: 3 };
		expect(reachOf(b).y).toBe(0.5);
		b.orientation = yawed(Math.PI / 2);
		expect(reachOf(b).x).toBeCloseTo(3, 9);
	});
});
