// The corporate office's exterior stair as drawn (#3444).
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { townLayout } from '../../core/earth/town';
import { buildCity } from './build';
import { coplanarOverlaps } from './coplanar';
import { CITY_LOOK } from './looks';
import { createOfficeStairView } from './officeStairView';

describe("the office's exterior stair, drawn (#3444)", () => {
	it.each([1, 5, 7, 42])(
		'has no face fighting another of its own or the office it stands against (seed %i)',
		(seed) => {
			const layout = townLayout(seed);
			const stair = layout.officeStair!;
			const view = createOfficeStairView(new Scene(new NullEngine()), stair, CITY_LOOK)!;
			const positions: number[] = [];
			// Each triangle turned to its own normal: the two are wound by different rules.
			const add = (p: ArrayLike<number>, n: ArrayLike<number>, index: ArrayLike<number>) => {
				for (let t = 0; t < index.length; t += 3) {
					const [a, b, c] = [index[t]!, index[t + 1]!, index[t + 2]!].map((i) =>
						Vector3.FromArray(p, i * 3)
					) as [Vector3, Vector3, Vector3];
					const out = Vector3.Dot(
						Vector3.Cross(b.subtract(a), c.subtract(a)),
						Vector3.FromArray(n, index[t]! * 3)
					);
					for (const v of out > 0 ? [a, b, c] : [a, c, b]) positions.push(v.x, v.y, v.z);
				}
			};
			const { mesh } = view;
			add(mesh.getVerticesData('position')!, mesh.getVerticesData('normal')!, mesh.getIndices()!);
			const steel = positions.length / 9;
			// The office as the city draws it: its walls, its roof and the cornice round it.
			const city = buildCity(layout, { lowPower: false, ruins: true });
			const office = city.sinking!(stair.building);
			add(office.positions, office.normals, office.indices);
			expect(positions.length / 9).toBeGreaterThan(steel);
			const indices = Array.from({ length: positions.length / 3 }, (_, i) => i);
			const found = coplanarOverlaps(positions, indices, { limit: 1000 })
				.filter(({ a, b }) => a < steel || b < steel)
				.map(({ a, b, at, area, apart }) => ({ steel: [a < steel, b < steel], at, area, apart }));
			expect(found).toEqual([]);
			view.dispose();
		}
	);
});
