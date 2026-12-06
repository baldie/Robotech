import { describe, expect, it } from 'vitest';
import { buildPath, pointAt, tangentAt } from './path';

describe('buildPath', () => {
	it('passes through every waypoint and records the arc length at each', () => {
		const points = [
			{ x: 0, y: 0, z: 0 },
			{ x: 100, y: 0, z: 0 },
			{ x: 100, y: 0, z: 100 },
			{ x: 0, y: 50, z: 100 }
		];
		const path = buildPath(points);
		expect(path.knots).toHaveLength(points.length);
		expect(path.knots[0]).toBe(0);
		expect(path.knots[3]).toBeCloseTo(path.total, 6);
		points.forEach((p, i) => {
			const at = pointAt(path, path.knots[i]!);
			expect(at.x).toBeCloseTo(p.x, 6);
			expect(at.y).toBeCloseTo(p.y, 6);
			expect(at.z).toBeCloseTo(p.z, 6);
		});
	});

	it('measures a straight line as its length', () => {
		const path = buildPath([
			{ x: 0, y: 0, z: 0 },
			{ x: 0, y: 0, z: 300 }
		]);
		expect(path.total).toBeCloseTo(300, 3);
		expect(pointAt(path, 150).z).toBeCloseTo(150, 3);
		const t = tangentAt(path, 150);
		expect(t.z).toBeCloseTo(1, 6);
	});

	it('clamps distances outside the path to its ends', () => {
		const path = buildPath([
			{ x: 0, y: 0, z: 0 },
			{ x: 10, y: 0, z: 0 }
		]);
		expect(pointAt(path, -5).x).toBeCloseTo(0, 6);
		expect(pointAt(path, 999).x).toBeCloseTo(10, 6);
	});
});
