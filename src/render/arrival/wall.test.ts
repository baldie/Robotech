import { describe, expect, it } from 'vitest';
import { CITY, cityLayout } from '../../core/city/layout';
import { seamAt } from '../../core/arrival/seam';
import { wallBreach } from '../../core/arrival/wall';
import {
	doorway,
	EDGE,
	edgesGeometry,
	FRAME,
	LEAF_PROUD,
	leavesGeometry,
	slideLeaves,
	wallGeometry,
	woundRim
} from './wall';

const breach = wallBreach(cityLayout(7));

describe('the doors high on the end wall, drawn (#594)', () => {
	it('tears the wound round the frame: every point of its rim is outside the frame', () => {
		for (const p of woundRim(breach)) {
			const outside = Math.abs(p.u) > breach.half.z - 1e-6 || Math.abs(p.v) > breach.half.y! - 1e-6;
			expect(outside).toBe(true);
		}
	});

	it('seals the wound with grey metal: nothing orange left on its edge (#2278)', () => {
		for (const options of [{}, { open: doorway(breach) }]) {
			const g = wallGeometry(breach, options);
			for (let i = 0; i < g.colors.length; i += 4) {
				const [r, gr, b] = [g.colors[i]!, g.colors[i + 1]!, g.colors[i + 2]!];
				// Hazard yellow is the frame's; nothing else may glow orange.
				const orange = r > 0.8 && gr < 0.6 && b < 0.2;
				expect(orange).toBe(false);
			}
		}
	});

	it('stands on the wall, into the hold, never behind it', () => {
		const g = wallGeometry(breach);
		expect(g.indices.length % 3).toBe(0);
		for (const i of g.indices) expect(i).toBeLessThan(g.positions.length / 3);
		for (let i = 0; i < g.positions.length; i += 3) {
			expect(g.positions[i]!).toBeGreaterThanOrEqual(CITY.x0 - 1e-9);
			expect(g.positions[i + 1]!).toBeLessThan(CITY.ceiling);
		}
	});

	it('hangs its leaves behind the frame’s face, filling the doorway between its bars', () => {
		expect(LEAF_PROUD).toBeLessThan(FRAME.proud);
		const { u, v } = doorway(breach);
		expect(u).toBeCloseTo(breach.half.z - FRAME.bar, 6);
		const zs = leavesGeometry(u, v).positions.filter((_, i) => i % 3 === 2);
		const ys = leavesGeometry(u, v).positions.filter((_, i) => i % 3 === 1);
		expect(Math.min(...zs)).toBeCloseTo(-u, 6);
		expect(Math.max(...zs)).toBeCloseTo(u, 6);
		expect(Math.min(...ys)).toBeCloseTo(-v, 6);
		expect(Math.max(...ys)).toBeCloseTo(v, 6);
	});
});

describe('the interlocking leaves (#2776)', () => {
	const u = 30;
	const v = 18;
	const leaves = leavesGeometry(u, v);
	/** Whether (y, z) lies on a face of the leaf on `side`, as it stands `shut`. */
	const covered = (shut: number, side: number, y: number, z: number) => {
		const at = new Float32Array(leaves.positions.length);
		slideLeaves(leaves, shut, u, v, at);
		for (let q = 0; q < at.length; q += 12) {
			if (!leaves.slides.slice(q / 3, q / 3 + 4).includes(side)) continue;
			// Each panel: out0, in0, in1, out1, its foot and head level.
			const [y0, y1] = [at[q + 1]!, at[q + 7]!];
			if (y < y0 || y > y1) continue;
			const k = (y - y0) / (y1 - y0);
			const edge = at[q + 5]! + (at[q + 8]! - at[q + 5]!) * k;
			if (side < 0 ? z <= edge : z >= edge) return true;
		}
		return false;
	};

	it('has a tooth on one leaf and its recess in the other', () => {
		const tip = seamAt(0, v);
		expect(tip).toBeGreaterThan(4);
		expect(seamAt(v * 0.9, v)).toBe(0);
		expect(covered(1, -1, 0.1, tip - 0.5)).toBe(true);
		expect(covered(1, 1, 0.1, tip - 0.5)).toBe(false);
		expect(covered(1, 1, v * 0.9, 0.5)).toBe(true);
	});

	it('shut, covers the whole opening once: no gap at the seam, no clipping', () => {
		for (let y = -v + 0.05; y < v; y += 0.37)
			for (let z = -u + 0.05; z < u; z += 0.41) {
				const both = [-1, 1].filter((side) => covered(1, side, y, z));
				expect(both).toHaveLength(1);
			}
	});

	it('never clips on the way, and open leaves the opening clear', () => {
		for (const shut of [0.3, 0.7, 0.95])
			for (let y = -v + 0.05; y < v; y += 0.6)
				for (let z = -u + 0.05; z < u; z += 0.7)
					expect(covered(shut, -1, y, z) && covered(shut, 1, y, z)).toBe(false);
		const at = new Float32Array(leaves.positions.length);
		slideLeaves(leaves, 0, u, v, at);
		for (let i = 2; i < at.length; i += 3) expect(Math.abs(at[i]!)).toBeCloseTo(u, 5);
	});

	it('runs its hazard edge along the seam, inside its own leaf', () => {
		const edge = edgesGeometry(v);
		edge.slides.forEach((side, i) => {
			const y = edge.positions[3 * i + 1]!;
			const off = (edge.positions[3 * i + 2]! - seamAt(y, v)) * side;
			expect(off).toBeGreaterThan(-1e-6);
			expect(off).toBeLessThan(EDGE.width * 3);
			expect(Math.abs(y)).toBeLessThanOrEqual(v + 1e-6);
		});
	});
});
