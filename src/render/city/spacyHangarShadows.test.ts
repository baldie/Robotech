// The hall's shadows (#1489): the Destroids and the generators cast them onto
// the hall's floor, as silhouettes dropped along the hall's light.
import { describe, expect, it } from 'vitest';
import type { ItemRef } from '../../core/city/kits';
import { cityLayout } from '../../core/city/simCity';
import type { SpacyHangar } from '../../core/city/spacyHangar';
import { dropShadows, HALL_LIGHT, hallCasters, SPACY_LOOK } from './spacyHangarView';

/** A unit cube's triangles, its foot on y = 0, centred on the origin on plan. */
function cube(): { positions: number[]; indices: number[] } {
	const positions: number[] = [];
	const indices: number[] = [];
	const quad = (a: number[], b: number[], c: number[], d: number[]) => {
		const n = positions.length / 3;
		positions.push(...a, ...b, ...c, ...d);
		indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
	};
	const p = (x: number, y: number, z: number) => [x * 0.5, y, z * 0.5];
	quad(p(-1, 1, -1), p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1));
	quad(p(-1, 0, -1), p(1, 0, -1), p(1, 0, 1), p(-1, 0, 1));
	quad(p(-1, 0, 1), p(1, 0, 1), p(1, 1, 1), p(-1, 1, 1));
	quad(p(1, 0, -1), p(-1, 0, -1), p(-1, 1, -1), p(1, 1, -1));
	quad(p(1, 0, 1), p(1, 0, -1), p(1, 1, -1), p(1, 1, 1));
	quad(p(-1, 0, -1), p(-1, 0, 1), p(-1, 1, 1), p(-1, 1, -1));
	return { positions, indices };
}

describe("the hangar hall's shadow casters (#1489)", () => {
	for (const seed of [1, 9])
		it(`city ${seed}: every Destroid's parts and every generator cast`, () => {
			const h = cityLayout('?unhangar=on', seed).spacyHangar as SpacyHangar;
			const casters = hallCasters(h);
			for (const d of h.destroids)
				for (const item of ['destroid/body', 'destroid/legA', 'destroid/legB'])
					expect(
						casters.some((p) => p.item === item && p.x === d.x && p.z === d.z),
						`${item} at ${d.x}, ${d.z}`
					).toBe(true);
			expect(casters.filter((p) => p.item === 'depotstores/generator').length).toBe(
				h.veritechs.length
			);
		});

	it("drops a caster's silhouette flat on the floor, from its foot away from the light", () => {
		const floor = -30;
		const item = 'test/cube' as ItemRef;
		const g = dropShadows(
			new Map([[item, [cube()]]]),
			[{ item, x: 10, y: floor, z: 20, yaw: 0, scale: 4, prop: -1 }],
			floor
		);
		expect(g.positions.length).toBeGreaterThan(0);
		const lift = floor + SPACY_LOOK.shadowLift;
		for (let i = 0; i < g.positions.length; i += 3) {
			expect(g.positions[i + 1]).toBeCloseTo(lift, 6);
			// Every face up, drawn as the floor is.
			expect(g.normals[i + 1]).toBeCloseTo(1, 6);
		}
		// Covers the cube's own foot, and reaches past it away from the light.
		const covers = (x: number, z: number) => {
			const p = g.positions;
			for (let i = 0; i < p.length; i += 9) {
				const [ax, az, bx, bz, cx, cz] = [
					p[i]!,
					p[i + 2]!,
					p[i + 3]!,
					p[i + 5]!,
					p[i + 6]!,
					p[i + 8]!
				];
				const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
				const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
				const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
				if (l1 >= -1e-6 && l2 >= -1e-6 && l1 + l2 <= 1 + 1e-6) return true;
			}
			return false;
		};
		expect(covers(10, 20)).toBe(true);
		const run = 4 / -HALL_LIGHT.y;
		expect(covers(10 + HALL_LIGHT.x * run * 0.9, 20 + HALL_LIGHT.z * run * 0.9)).toBe(true);
		expect(covers(10 - HALL_LIGHT.x * run * 0.9 - 3, 20 - HALL_LIGHT.z * run * 0.9 - 3)).toBe(
			false
		);
	});
});
