import { describe, expect, it } from 'vitest';
import { CITY } from '../../core/city/layout';
import { buildCity } from './build';
import { coplanarOverlaps } from './coplanar';
import { Geo } from './geometry';
import { macrossCity } from '../../core/city/city.fixtures';

const style = { color: [0.5, 0.5, 0.5], pattern: 0 } as const;

describe('coplanarOverlaps (#486)', () => {
	it('finds a face drawn twice', () => {
		const g = new Geo();
		g.quad([0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0], style);
		g.quad([2, 2, 0], [8, 2, 0], [8, 8, 0], [2, 8, 0], style);
		const found = coplanarOverlaps(g.positions, g.indices);
		expect(found.length).toBeGreaterThan(0);
		expect(found.reduce((s, o) => s + o.area, 0)).toBeCloseTo(36, 3);
	});

	it('finds one a hair off the other, far from the origin', () => {
		const g = new Geo();
		g.place = { x: 1100, y: 0, z: -680, yaw: 0.37, size: 1 };
		g.quad([0, 0, 0], [4, 0, 0], [4, 2, 0], [0, 2, 0], style);
		g.quad([1, 0.5, 0.004], [3, 0.5, 0.004], [3, 1.5, 0.004], [1, 1.5, 0.004], style);
		expect(coplanarOverlaps(g.positions, g.indices)).toHaveLength(2);
	});

	it('leaves alone faces back to back, side by side, or lifted clear', () => {
		const g = new Geo();
		// A wall and the back of a box set against it: the box's back is culled.
		g.quad([0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0], style);
		g.quad([0, 0, 0], [0, 10, 0], [10, 10, 0], [10, 0, 0], style);
		// The next panel along, sharing an edge.
		g.quad([10, 0, 0], [20, 0, 0], [20, 10, 0], [10, 10, 0], style);
		// A plaque 2 cm proud.
		g.quad([2, 2, 0.02], [4, 2, 0.02], [4, 4, 0.02], [2, 4, 0.02], style);
		expect(coplanarOverlaps(g.positions, g.indices)).toEqual([]);
	});
});

describe('the city has no face drawn over another (#486)', () => {
	// Without the props and the highway: parked cars that overlap one another
	// and the highway's spans, which overlap at every bend, are known and listed
	// on #486. Everything else, the buildings, the hold, the terraces, the tram,
	// the bridges and the lane paint, has no two faces fighting.
	const layout = macrossCity(5);
	const geometry = buildCity({ ...layout, props: [], highway: null }, { lowPower: false });
	const groups = [
		...geometry.tiles.map((t, i) => [`tile ${i}`, t] as const),
		['hold', geometry.hold] as const,
		['lane paint', geometry.markings] as const
	];

	it.each(groups)('%s', (_, geo) => {
		const found = coplanarOverlaps(geo.positions, geo.indices, { limit: 5 });
		expect(found.map((o) => ({ at: o.at.map(Math.round), area: o.area }))).toEqual([]);
	});

	it('keeps everything facing into the hold clear of its walls', () => {
		// Seen from the far end of the hold, 2.4 km off, a depth step is 14 cm:
		// nothing facing the same way as a wall may stand within half a metre of it.
		const walls = [
			{ axis: 2, at: CITY.z0, inward: 1 },
			{ axis: 2, at: CITY.z1, inward: -1 },
			{ axis: 0, at: CITY.x0, inward: 1 }
		];
		const near: string[] = [];
		for (const [name, geo] of [...groups].filter(([n]) => n !== 'hold')) {
			const p = geo.positions,
				n = geo.normals,
				idx = geo.indices;
			for (let t = 0; t < idx.length; t += 3) {
				const v = [idx[t]!, idx[t + 1]!, idx[t + 2]!];
				for (const w of walls) {
					const on = v.every((i) => Math.abs(p[i * 3 + w.axis]! - w.at) < 0.5);
					if (on && n[v[0]! * 3 + w.axis]! * w.inward > 0.9)
						near.push(`${name} at ${w.axis ? 'z' : 'x'} ${w.at}`);
				}
			}
		}
		expect(near).toEqual([]);
	});
});
