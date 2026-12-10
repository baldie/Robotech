import { Matrix, Vector3 } from '@babylonjs/core/Maths/math';
import { describe, expect, it } from 'vitest';
import { instanceMatrix, placementMatrix } from './kitView';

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

	it('lays a knocked-over piece on its front, its top toward where it faced (#531)', () => {
		const out = new Float32Array(16);
		// Facing +x (yaw π/2), tipped π/2, resting 0.25 m up on its depth.
		placementMatrix(out, 0, {
			item: 'office/chair',
			x: 5,
			y: 1,
			z: -2,
			yaw: Math.PI / 2,
			scale: 2,
			prop: -1,
			tip: Math.PI / 2,
			rise: 0.25
		});
		const m = Matrix.FromArray(out);
		const top = Vector3.TransformCoordinates(new Vector3(0, 1, 0), m);
		expect(top.x).toBeCloseTo(7);
		expect(top.y).toBeCloseTo(1.25);
		expect(top.z).toBeCloseTo(-2);
		// Its front now points down; its side stays its side.
		const front = Vector3.TransformCoordinates(new Vector3(0, 0, 1), m);
		expect(front.y).toBeCloseTo(-0.75);
		const side = Vector3.TransformCoordinates(new Vector3(1, 0, 0), m);
		expect(side.z).toBeCloseTo(-4);
		// Untipped, the same as before.
		const a = new Float32Array(16),
			b = new Float32Array(16);
		instanceMatrix(a, 0, 1, 2, 3, 0.4, 1.5, 1.2);
		instanceMatrix(b, 0, 1, 2, 3, 0.4, 1.5, 1.2, 0);
		expect([...a]).toEqual([...b]);
	});
});
