import { Matrix, Vector3 } from '@babylonjs/core/Maths/math';
import { describe, expect, it } from 'vitest';
import { instanceMatrix } from './kitView';

describe('instanceMatrix', () => {
	const place = (yaw: number, scale: number, stretch?: number) => {
		const out = new Float32Array(16);
		instanceMatrix(out, 0, 5, 1, -2, yaw, scale, stretch);
		return Matrix.FromArray(out);
	};

	it('turns, scales and moves an item', () => {
		const m = place(Math.PI / 2, 2);
		// Yaw π/2 takes +x to -z, +z to +x.
		const x = Vector3.TransformCoordinates(new Vector3(1, 0, 0), m);
		expect(x.x).toBeCloseTo(5);
		expect(x.y).toBeCloseTo(1);
		expect(x.z).toBeCloseTo(-4);
		const z = Vector3.TransformCoordinates(new Vector3(0, 0, 1), m);
		expect(z.x).toBeCloseTo(7);
		expect(z.z).toBeCloseTo(-2);
	});

	it('stretches only the item’s own x: a wall panel cut to its run (#417)', () => {
		const m = place(Math.PI / 2, 1, 3);
		const x = Vector3.TransformCoordinates(new Vector3(1, 0, 0), m);
		expect(x.x).toBeCloseTo(5);
		expect(x.z).toBeCloseTo(-5);
		const y = Vector3.TransformCoordinates(new Vector3(0, 1, 0), m);
		expect(y.y).toBeCloseTo(2);
		const z = Vector3.TransformCoordinates(new Vector3(0, 0, 1), m);
		expect(z.x).toBeCloseTo(6);
		expect(z.z).toBeCloseTo(-2);
	});
});
