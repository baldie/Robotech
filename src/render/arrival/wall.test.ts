import { describe, expect, it } from 'vitest';
import { CITY, cityLayout } from '../../core/city/layout';
import { wallBreach } from '../../core/arrival/wall';
import {
	doorway,
	edgeGeometry,
	FRAME,
	LEAF_PROUD,
	leafGeometry,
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
		const leaf = leafGeometry(v);
		const zs = leaf.positions.filter((_, i) => i % 3 === 2);
		const ys = leaf.positions.filter((_, i) => i % 3 === 1);
		expect(Math.min(...zs)).toBe(0);
		expect(Math.max(...zs)).toBe(1);
		expect(Math.min(...ys)).toBeCloseTo(-v, 6);
		expect(Math.max(...ys)).toBeCloseTo(v, 6);
		// The hazard edge sits inside the leaf, behind its meeting edge, narrower than a bar.
		const edge = edgeGeometry(v);
		const ez = edge.positions.filter((_, i) => i % 3 === 2);
		expect(Math.max(...ez)).toBe(0);
		expect(Math.min(...ez)).toBeGreaterThan(-FRAME.bar);
	});
});
