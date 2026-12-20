// Slanted roofs cut through the top row of windows (#2246): the city shader
// paints a facade's glass up to the face's top less a margin, and reads that
// top from the face's height attribute. A wedge's gable end slopes, so it must
// tell the shader its real top at each corner, never one end's for the whole.
import { describe, expect, it } from 'vitest';
import {
	GLAZED,
	paneBands,
	underSlant,
	UNDER_SLANT_GLSL,
	windowRects
} from '../../core/city/facade';
import { macrossCity } from '../../core/city/levels';
import { facetsOf, wallTopAt } from '../../core/city/stairFrame';
import { Geo, P, type FaceStyle } from './geometry';
import { CITY_FRAGMENT } from './shader';

const style: FaceStyle = { color: [0.5, 0.5, 0.5], pattern: P.grid };
const SIDES = ['x0', 'x1', 'z0', 'z1'] as const;

describe("a wedge's walls tell the shader their real top (#2246)", () => {
	for (const side of SIDES)
		it(`on a roof falling to ${side}, at every corner of every wall`, () => {
			const g = new Geo();
			// 30 by 24 on plan, 0 to 20 high, its roof 8 lower on `side`.
			g.wedge(0, 30, 0, 20, 0, 24, side, 8, style, style);
			// Its four walls come first, four corners each: a, b along the foot, then c over b, d over a.
			for (let wall = 0; wall < 4; wall++) {
				const v = wall * 4;
				const y = (i: number) => g.positions[(v + i) * 3 + 1]!;
				// The wall's top over each corner: c over b, d over a.
				const tops = [y(3), y(2), y(2), y(3)];
				for (let i = 0; i < 4; i++) {
					const k = v + i;
					const base = g.uv2s[k * 2]!;
					const height = g.faces[k * 4 + 1]!;
					expect(base + height, `wall ${wall} corner ${'abcd'[i]}`).toBeCloseTo(tops[i]!, 5);
				}
			}
		});
});

describe('the shader keeps whole panes under a slant, as core does (#2246)', () => {
	it('gates every facade pattern with the slant rule', () => {
		expect(CITY_FRAGMENT).toContain(UNDER_SLANT_GLSL);
		for (const facade of GLAZED) expect(CITY_FRAGMENT, facade).toContain(paneBands(facade));
	});

	it("draws exactly the panes core keeps on city 5's gables, frames and all", () => {
		const city = macrossCity(5);
		let gables = 0,
			kept = 0,
			dropped = 0;
		city.buildings.forEach((b) => {
			const ground = b.parts[0]!.y0;
			for (const p of b.parts) {
				if (p.shape !== 'wedge' || !p.slope || p.facade === 'plain') continue;
				const facade = p.facade;
				for (const f of facetsOf(p, () => false)) {
					const l = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
					const dir = [(f.b[0] - f.a[0]) / l, (f.b[1] - f.a[1]) / l] as const;
					const top = (s: number) => wallTopAt(p, f.a[0] + dir[0] * s, f.a[1] + dir[1] * s);
					const slope = (top(l) - top(0)) / l;
					if (Math.abs(slope) < 1e-3) continue;
					gables++;
					const faceTop = f.faceTop - ground;
					expect(faceTop).toBeCloseTo(top(0) - ground, 6);
					for (const r of windowRects(facade, p.shops, 0, l, 0, faceTop, faceTop, false, f.uEnd)) {
						if (r.y1 <= 4.4) continue;
						// core/city/glass Panes, relief, acUnits: under the wall's top at both ends.
						const core = ground + r.y1 <= Math.min(top(r.u0), top(r.u1)) + 1e-6;
						if (core) kept++;
						else dropped++;
						const mu = (r.u0 + r.u1) / 2,
							my = (r.y0 + r.y1) / 2;
						// The pane itself, near each corner, and its frame just outside it
						// (the curtain wall has none: its 0.2 m mullions are all there is between panes).
						const at: [number, number][] = [
							[mu, my],
							[r.u0 + 0.05, r.y0 + 0.05],
							[r.u1 - 0.05, r.y1 - 0.05],
							[r.u0 + 0.05, r.y1 - 0.05],
							[r.u1 - 0.05, r.y0 + 0.05],
							...(facade === 'curtain'
								? []
								: ([
										[mu, r.y1 + 0.2],
										[r.u1 + 0.1, my]
									] as [number, number][]))
						];
						for (const [u, y] of at)
							expect(
								underSlant(facade, u, y, faceTop, slope, f.uEnd),
								`${facade} pane ${r.u0.toFixed(1)}..${r.u1.toFixed(1)} x ${r.y0}..${r.y1} at ${u.toFixed(2)}, ${y.toFixed(2)}`
							).toBe(core);
					}
				}
			}
		});
		// The sample holds the bug's case: gables with panes kept and panes the slant drops.
		expect(gables).toBeGreaterThan(10);
		expect(kept).toBeGreaterThan(0);
		expect(dropped).toBeGreaterThan(0);
	});
});
