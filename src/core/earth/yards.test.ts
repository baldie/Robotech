// The Earth town's dropped yard pieces lie on the grass as baked (#3779): a
// child's bike or a fallen fence panel is already laid flat in the `yards` kit
// (tools/assets/homes.ts), so placing it with a second roll stands it upright
// and buries its wheels. Measure the committed kit through the render's own
// transform (render/city/kitFrame drawnPositions and placementMatrix).
import { beforeAll, describe, expect, it } from 'vitest';
import { kitTriangles } from '../../../tools/assets/towerSolid';
import { drawnPositions, placementMatrix } from '../../render/city/kitFrame';
import type { Placement } from '../city/dressing';
import { townLayout } from './town';

/** Lowest and highest world y (m) of `pts` (already mirrored into Babylon's frame) placed by `p`. */
function worldYRange(
	pts: Float32Array,
	p: Placement,
	m: Float32Array
): { min: number; max: number } {
	placementMatrix(m, 0, p);
	let min = Infinity;
	let max = -Infinity;
	for (let i = 0; i < pts.length; i += 3) {
		const y = pts[i]! * m[1]! + pts[i + 1]! * m[5]! + pts[i + 2]! * m[9]! + m[13]!;
		if (y < min) min = y;
		if (y > max) max = y;
	}
	return { min, max };
}

const SEEDS = [1, 5] as const;

describe("the Earth town's yard bikes (#3779)", () => {
	const drawn = new Map<string, Float32Array>();

	beforeAll(async () => {
		for (const [name, tris] of await kitTriangles('yards')) drawn.set(name, drawnPositions(tris));
	}, 30_000);

	it('lie on their sides on the grass instead of standing half-buried', () => {
		const bikePts = drawn.get('bike');
		expect(bikePts?.length ?? 0).toBeGreaterThan(0);
		const m = new Float32Array(16);
		let count = 0;
		for (const seed of SEEDS) {
			const bikes = (townLayout(seed).yards ?? []).filter((p) => p.item === 'yards/bike');
			expect(bikes.length, `seed ${seed} bike count`).toBeGreaterThan(0);
			for (const p of bikes) {
				count++;
				const { min, max } = worldYRange(bikePts!, p, m);
				expect(
					min,
					`seed ${seed} bike at (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) lowest y`
				).toBeGreaterThanOrEqual(-0.05);
				expect(
					max,
					`seed ${seed} bike at (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) highest y`
				).toBeLessThanOrEqual(0.85);
				expect(p.still).toBe(true);
				expect(p.left).toBe(true);
			}
		}
		expect(count).toBeGreaterThanOrEqual(12);
	});

	it('keep fallen fence panels flat on the grass as baked', () => {
		const m = new Float32Array(16);
		let count = 0;
		for (const seed of SEEDS) {
			const fallen = (townLayout(seed).yards ?? []).filter(
				(p) => p.item === 'yards/picket-down' || p.item === 'yards/privacy-down'
			);
			for (const p of fallen) {
				const id = p.item.slice('yards/'.length);
				const pts = drawn.get(id)!;
				count++;
				const { min, max } = worldYRange(pts, p, m);
				expect(min, `seed ${seed} ${p.item} lowest y`).toBeGreaterThanOrEqual(-0.05);
				expect(max, `seed ${seed} ${p.item} highest y`).toBeLessThanOrEqual(0.6);
			}
		}
		expect(count).toBeGreaterThan(0);
	});
});
