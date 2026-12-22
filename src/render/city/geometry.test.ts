import { describe, expect, it } from 'vitest';
import { Geo, P, rgb, type FaceStyle } from './geometry';

const style: FaceStyle = { color: [1, 1, 1], pattern: P.plain };

/**
 * Every triangle must turn the same way relative to its normal, or culling
 * eats half the city. The convention: a triangle faces -cross(b - a, c - a).
 */
function windingAgrees(g: Geo): string[] {
	const bad: string[] = [];
	const at = (i: number) => [g.positions[i * 3]!, g.positions[i * 3 + 1]!, g.positions[i * 3 + 2]!];
	for (let t = 0; t < g.indices.length; t += 3) {
		const [a, b, c] = [g.indices[t]!, g.indices[t + 1]!, g.indices[t + 2]!];
		const pa = at(a),
			pb = at(b),
			pc = at(c);
		const u = [pb[0]! - pa[0]!, pb[1]! - pa[1]!, pb[2]! - pa[2]!];
		const v = [pc[0]! - pa[0]!, pc[1]! - pa[1]!, pc[2]! - pa[2]!];
		const facing = [
			-(u[1]! * v[2]! - u[2]! * v[1]!),
			-(u[2]! * v[0]! - u[0]! * v[2]!),
			-(u[0]! * v[1]! - u[1]! * v[0]!)
		];
		const n = [0, 1, 2].map(
			(k) => g.normals[a * 3 + k]! + g.normals[b * 3 + k]! + g.normals[c * 3 + k]!
		);
		if (facing[0]! * n[0]! + facing[1]! * n[1]! + facing[2]! * n[2]! <= 0) bad.push(`tri ${t / 3}`);
	}
	return bad;
}

describe('Geo', () => {
	it('lays flat polygons facing up or down, whichever way their outline runs', () => {
		const square = [
			[0, 0],
			[4, 0],
			[4, 3],
			[0, 3]
		] as const;
		for (const outline of [square, [...square].reverse()])
			for (const up of [true, false]) {
				const g = new Geo();
				g.flat(outline, 2, up, style);
				expect(g.triangleCount).toBe(2);
				expect(windingAgrees(g)).toEqual([]);
				expect(Math.sign(g.normals[1]!)).toBe(up ? 1 : -1);
			}
	});

	it('builds a box of outward faces, five without the bottom', () => {
		const g = new Geo();
		g.box(0, 10, 0, 20, 0, 5, style);
		expect(g.triangleCount).toBe(10);
		expect(windingAgrees(g)).toEqual([]);
	});

	it('gives every shape a down-facing underside when asked, and none otherwise (#401)', () => {
		const under: FaceStyle = { color: [0.5, 0.5, 0.5], pattern: P.plain, ink: false };
		const shapes: [string, (g: Geo, u: FaceStyle | null) => void][] = [
			[
				'box',
				(g, u) => g.box(0, 10, 5, 20, 0, 8, style, style, u ? { bottom: true, under: u } : {})
			],
			['wedge', (g, u) => g.wedge(0, 8, 5, 12, 0, 6, 'x1', 4, style, style, u)],
			['chamfer', (g, u) => g.chamfered(0, 20, 5, 30, 0, 14, 3, style, style, u)],
			['cylinder', (g, u) => g.cylinder(0, 0, 3, 3, 5, 9, 12, style, style, 0, u)]
		];
		for (const [name, make] of shapes) {
			const plain = new Geo(),
				capped = new Geo();
			make(plain, null);
			make(capped, under);
			expect(capped.triangleCount, name).toBeGreaterThan(plain.triangleCount);
			expect(windingAgrees(capped), name).toEqual([]);
			// The new vertices sit at the part's bottom, face straight down, and carry the soffit colour.
			let down = 0;
			for (let v = plain.vertexCount; v < capped.vertexCount; v++) {
				expect(capped.normals[v * 3 + 1], name).toBe(-1);
				expect(capped.positions[v * 3 + 1], name).toBe(5);
				expect(capped.colors[v * 4], name).toBeCloseTo(0.5);
				down++;
			}
			expect(down, name).toBeGreaterThan(0);
		}
	});

	it('winds every shape the same way, placed and turned', () => {
		const g = new Geo();
		g.place = { x: 30, y: 2, z: -8, yaw: 0.7, size: 1.3 };
		g.box(-1, 1, 0, 3, -2, 2, style, style, { bottom: true });
		g.wedge(0, 8, 0, 12, 0, 6, 'x1', 4, style, style);
		g.cylinder(0, 0, 3, 3, 0, 9, 12, style);
		g.pyramid(0, 4, 0, 2, 0, 4, style);
		g.chamfered(0, 20, 0, 30, 0, 14, 3, style, style);
		g.blob(0, 5, 0, 2, 1.5, style, 1);
		expect(windingAgrees(g)).toEqual([]);
	});

	it('gives side walls their size in metres and their height in the world', () => {
		const g = new Geo();
		g.box(0, 10, 4, 24, 0, 6, { ...style, shops: true });
		// First face, -z: 10 wide, 20 tall, standing at y 4.
		expect(Array.from(g.faces.slice(0, 4))).toEqual([10, 20, P.plain, 1]);
		expect(g.uv2s[0]).toBe(4);
		expect(Array.from(g.uvs.slice(0, 8))).toEqual([0, 0, 10, 0, 10, 20, 0, 20]);
	});

	it('collects into typed arrays, ready to upload without a copy into doubles', () => {
		const g = new Geo();
		for (let i = 0; i < 400; i++) g.box(i, i + 1, 0, 1, 0, 1, style);
		expect(g.positions).toBeInstanceOf(Float32Array);
		expect(g.indices).toBeInstanceOf(Uint32Array);
		expect(g.positions.length).toBe(g.vertexCount * 3);
		expect(g.indices.length).toBe(g.triangleCount * 3);
		expect(g.positions[g.positions.length - 3]).toBe(399);
	});

	it('reads hex colours', () => {
		expect(rgb('#ff8000')).toEqual([1, 128 / 255, 0]);
	});
});
