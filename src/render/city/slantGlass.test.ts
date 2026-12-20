// Slanted roofs cut through the top row of windows (#2246): the city shader
// paints a facade's glass up to the face's top less a margin, and reads that
// top from the face's height attribute. A wedge's gable end slopes, so it must
// tell the shader its real top at each corner, never one end's for the whole.
import { describe, expect, it } from 'vitest';
import { Geo, P, type FaceStyle } from './geometry';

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
