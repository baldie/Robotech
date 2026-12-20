import { describe, expect, it } from 'vitest';
import type { Placement } from '../../core/city/dressing';
import { drawnPositions, instanceMatrix, placementMatrix } from './kitFrame';

/** Reference row-major 4x4 transform: scale(s*stretch, s*tall, s), Rz(roll), Rx(tip), Ry(yaw), T(x,y,z). */
function refMatrix(
	x: number,
	y: number,
	z: number,
	yaw: number,
	scale: number,
	stretch: number,
	tip: number,
	tall: number,
	roll: number
): Float32Array {
	const cy = Math.cos(yaw),
		sy = Math.sin(yaw),
		ct = Math.cos(tip),
		st = Math.sin(tip),
		cr = Math.cos(roll),
		sr = Math.sin(roll);
	// Transform a basis vector (vx, vy, vz) through Rz(roll) -> Rx(tip) -> Ry(yaw)
	const rot = (vx: number, vy: number, vz: number): [number, number, number] => {
		// Rz(roll) in Babylon left-handed row-vector convention: x' = x*cr - y*sr? Wait:
		// kitFrame defines roll as: x-axis -> (cr, sr, 0), y-axis -> (-sr, cr, 0), z-axis -> (0, 0, 1).
		const x1 = vx * cr - vy * sr;
		const y1 = vx * sr + vy * cr;
		const z1 = vz;
		// Rx(tip): (x1, y1*ct - z1*st, y1*st + z1*ct)
		const x2 = x1;
		const y2 = y1 * ct - z1 * st;
		const z2 = y1 * st + z1 * ct;
		// Ry(yaw): (x2*cy + z2*sy, y2, -x2*sy + z2*cy)
		return [x2 * cy + z2 * sy, y2, -x2 * sy + z2 * cy];
	};
	const ax = rot(scale * stretch, 0, 0);
	const ay = rot(0, scale * tall, 0);
	const az = rot(0, 0, scale);
	return new Float32Array([
		ax[0],
		ax[1],
		ax[2],
		0,
		ay[0],
		ay[1],
		ay[2],
		0,
		az[0],
		az[1],
		az[2],
		0,
		x,
		y,
		z,
		1
	]);
}

describe('kitFrame', () => {
	it('drawnPositions negates x without mutating input', () => {
		const src = [1, 2, 3, -4, 5, 6];
		const out = drawnPositions(src);
		expect(Array.from(out)).toEqual([-1, 2, 3, 4, 5, 6]);
		expect(src).toEqual([1, 2, 3, -4, 5, 6]);
	});

	it('instanceMatrix writes flat (no tip, no roll) into the target slot only', () => {
		const out = new Float32Array(48).fill(99);
		instanceMatrix(out, 1, 10, 20, -30, 0.7, 2.5, 1.4, 0, 1.8, 0);
		const expected = refMatrix(10, 20, -30, 0.7, 2.5, 1.4, 0, 1.8, 0);
		for (let i = 0; i < 16; i++) {
			expect(out[i]).toBe(99);
			expect(out[16 + i]).toBeCloseTo(expected[i]!, 5);
			expect(out[32 + i]).toBe(99);
		}
	});

	it('instanceMatrix writes tipped (tip != 0, roll == 0) matching reference', () => {
		const out = new Float32Array(32).fill(-1);
		instanceMatrix(out, 1, -5, 1.5, 8, -1.1, 1.2, 0.9, 0.65, 2.1, 0);
		const expected = refMatrix(-5, 1.5, 8, -1.1, 1.2, 0.9, 0.65, 2.1, 0);
		for (let i = 0; i < 16; i++) {
			expect(out[i]).toBe(-1);
			expect(out[16 + i]).toBeCloseTo(expected[i]!, 5);
		}
	});

	it('instanceMatrix writes rolled (roll != 0, with and without tip) matching reference', () => {
		for (const tip of [0, 0.45, -1.2]) {
			const out = new Float32Array(32).fill(7);
			instanceMatrix(out, 0, 3, -4, 9, 1.3, 1.7, 1.25, tip, 0.8, -0.55);
			const expected = refMatrix(3, -4, 9, 1.3, 1.7, 1.25, tip, 0.8, -0.55);
			for (let i = 0; i < 16; i++) {
				expect(out[i]).toBeCloseTo(expected[i]!, 5);
				expect(out[16 + i]).toBe(7);
			}
		}
	});

	it('placementMatrix applies rise and forwards optional fields', () => {
		const out = new Float32Array(16);
		const p = {
			x: 4,
			y: 2,
			z: -6,
			yaw: 0.5,
			scale: 1.5,
			stretch: 1.2,
			tall: 1.3,
			tip: 0.2,
			roll: 0.3,
			rise: 0.75
		} as Placement;
		placementMatrix(out, 0, p);
		const expected = refMatrix(4, 2.75, -6, 0.5, 1.5, 1.2, 0.2, 1.3, 0.3);
		for (let i = 0; i < 16; i++) {
			expect(out[i]).toBeCloseTo(expected[i]!, 5);
		}
	});
});
