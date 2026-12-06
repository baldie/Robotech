import { describe, expect, it } from 'vitest';
import { backdropShader, faceDirection, paintBackdrop, SPACE } from './backdrop';
import { BAND_NORMAL } from './starfield';

describe('faceDirection', () => {
	it('points each face centre down its axis', () => {
		const axes = [
			[1, 0, 0],
			[-1, 0, 0],
			[0, 1, 0],
			[0, -1, 0],
			[0, 0, 1],
			[0, 0, -1]
		];
		axes.forEach((axis, face) => {
			const d = faceDirection(face, 63.5, 63.5, 128);
			axis.forEach((a, k) => expect(d[k]).toBeCloseTo(a, 5));
		});
	});

	it('meets the neighbouring face at a shared edge (+Z right edge is +X left edge)', () => {
		const size = 64;
		for (const y of [0, 20, 63]) {
			const z = faceDirection(4, size - 0.5, y, size),
				x = faceDirection(0, -0.5, y, size);
			z.forEach((c, k) => expect(c).toBeCloseTo(x[k]!, 5));
		}
	});
});

describe('paintBackdrop', () => {
	it('paints six opaque square faces, reproducibly', () => {
		const a = paintBackdrop('nebula', 16),
			b = paintBackdrop('nebula', 16);
		expect(a).toHaveLength(6);
		for (const face of a) {
			expect(face.length).toBe(16 * 16 * 4);
			for (let i = 3; i < face.length; i += 4) expect(face[i]).toBe(255);
		}
		expect(a).toEqual(b);
	});

	it('keeps the nebula faint: dark away from the band, brighter on it', () => {
		const shade = backdropShader('nebula');
		const off = shade(BAND_NORMAL as [number, number, number]);
		off.forEach((c, k) => expect(c).toBeCloseTo(SPACE[k]!, 3));
		// Average along the band beats the empty sky, and never glares.
		let sum = 0;
		for (let i = 0; i < 64; i++) {
			const t = (i / 64) * Math.PI * 2;
			// +Z lies in the band plane by construction; rotate it round the normal.
			const [nx, ny, nz] = BAND_NORMAL;
			const along = [-nz * nx, -nz * ny, 1 - nz * nz];
			const l = Math.hypot(...along);
			const a = along.map((v) => v / l);
			const b = [ny * a[2]! - nz * a[1]!, nz * a[0]! - nx * a[2]!, nx * a[1]! - ny * a[0]!];
			const c = shade(
				a.map((v, k) => v * Math.cos(t) + b[k]! * Math.sin(t)) as [number, number, number]
			);
			sum += c[0] + c[1] + c[2];
			expect(Math.max(...c)).toBeLessThan(0.5);
		}
		expect(sum / 64).toBeGreaterThan((SPACE[0] + SPACE[1] + SPACE[2]) * 1.5);
	});

	it('brightens the navy gradient toward the key light', () => {
		const shade = backdropShader('navy');
		const toward = shade([0.7 / 1.3, 1 / 1.3, -0.45 / 1.3]);
		const away = shade([-0.7 / 1.3, -1 / 1.3, 0.45 / 1.3]);
		expect(toward[2]).toBeGreaterThan(away[2] * 3);
	});
});
