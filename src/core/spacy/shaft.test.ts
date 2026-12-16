import { describe, expect, it } from 'vitest';
import { DESTROID_CUT, hatchShaft } from '../beacon/cutscene';
import { HATCH } from '../beacon/hatch';
import { padShaft, SHAFT, shaftFaces, turnedShaft, type P } from './shaft';

const normalY = (a: P, b: P, c: P) => {
	const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
	const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
	return u[2]! * v[0]! - u[0]! * v[2]!;
};

describe('the lift shaft both lifts share (#1747)', () => {
	it("the hangar's: four walls and a hazard band round its foot, open at the bottom", () => {
		const s = padShaft({ x0: 0, x1: 14, z0: 0, z1: 14 }, 0, -10);
		const faces = shaftFaces(s);
		expect(faces.map((f) => f.tone)).toEqual([
			'wallDark',
			'wall',
			'wallDark',
			'wall',
			'hazard',
			'hazard',
			'hazard',
			'hazard'
		]);
		// The walls from the street to the band; the band its last metre.
		for (const f of faces.slice(0, 4)) {
			expect(Math.max(...f.at.map((p) => p[1]))).toBe(0);
			expect(Math.min(...f.at.map((p) => p[1]))).toBe(-10 + SHAFT.stripe);
		}
		for (const f of faces.slice(4)) expect(Math.min(...f.at.map((p) => p[1]))).toBe(-10);
	});

	it("the hatch's: the opening on plan, turned to its street, closed by a floor facing up", () => {
		const at = { x: 100, y: 2, z: -50 };
		for (const yaw of [0, 0.7, Math.PI / 2]) {
			const s = hatchShaft(at, yaw);
			const [a, b, c, d] = s.corners;
			const len = (p: readonly number[], q: readonly number[]) =>
				Math.hypot(q[0]! - p[0]!, q[1]! - p[1]!);
			expect(len(a, b)).toBeCloseTo(HATCH.wide);
			expect(len(b, c)).toBeCloseTo(HATCH.long);
			expect(len(c, d)).toBeCloseTo(HATCH.wide);
			expect((a[0] + c[0]) / 2).toBeCloseTo(at.x);
			expect((a[1] + c[1]) / 2).toBeCloseTo(at.z);
			// Under the deck's underside at its lowest stop.
			expect(s.top).toBe(at.y);
			expect(s.foot).toBeLessThan(at.y - DESTROID_CUT.depth - SHAFT.deck);
			const floor = shaftFaces(s).find((f) => f.tone === 'floor')!;
			expect(normalY(floor.at[0], floor.at[1], floor.at[2])).toBeGreaterThan(0);
		}
	});

	it('a turned shaft goes round the way a pad does, so its walls face the same way', () => {
		const pad = shaftFaces(padShaft({ x0: -5, x1: 5, z0: -6, z1: 6 }, 0, -8));
		const turned = shaftFaces(turnedShaft({ x: 0, z: 0 }, 0, 10, 12, 0, -8));
		for (let i = 0; i < 8; i++)
			for (let k = 0; k < 4; k++)
				for (let j = 0; j < 3; j++) expect(turned[i]!.at[k]![j]).toBeCloseTo(pad[i]!.at[k]![j]!);
	});
});
