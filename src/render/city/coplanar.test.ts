import { describe, expect, it } from 'vitest';
import { CITY } from '../../core/city/layout';
import { macrossCity } from '../../core/city/levels';
import { buildCity } from './build';
import { coplanarOverlaps } from './coplanar';
import { Geo } from './geometry';
import { FOOT_NEAR } from '../../core/camera/hull';
import { CAMERA_NEAR } from '../../core/sdf1';
import { depthStep, FIGHT_GAP, FIGHT_RANGE, STEPS_PER_LAYER } from '../coplanar';
import { CITY_LOOK } from './looks';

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
		// A plaque proud by half as much again as the gap that fights.
		const proud = FIGHT_GAP * 1.5;
		g.quad([2, 2, proud], [4, 2, proud], [4, 4, proud], [2, 4, proud], style);
		expect(coplanarOverlaps(g.positions, g.indices)).toEqual([]);
	});

	// #1531: the boxes were padded by a millimetre whatever the gap, so faces a
	// few millimetres apart were never compared, and the default gap was a guess.
	it.each([1, 2, 5, 10, 15])('finds a face %i mm off another, by default', (mm) => {
		const g = new Geo();
		g.place = { x: -940, y: 0, z: 310, yaw: 0, size: 1 };
		// A floor, and a strip lying on it.
		g.quad([0, 0, 0], [0, 0, 6], [10, 0, 6], [10, 0, 0], style);
		const y = mm / 1000;
		g.quad([2, y, 2], [2, y, 3], [8, y, 3], [8, y, 2], style);
		const found = coplanarOverlaps(g.positions, g.indices);
		expect(found.reduce((s, o) => s + o.area, 0)).toBeCloseTo(6, 3);
		expect(found[0]!.apart).toBeCloseTo(y, 4);
	});

	it('meets every pair the gap allows, whatever the gap', () => {
		const g = new Geo();
		g.quad([0, 0, 0], [0, 0, 6], [10, 0, 6], [10, 0, 0], style);
		g.quad([2, 0.04, 2], [2, 0.04, 3], [8, 0.04, 3], [8, 0.04, 2], style);
		expect(coplanarOverlaps(g.positions, g.indices, { gap: 0.03 })).toEqual([]);
		expect(coplanarOverlaps(g.positions, g.indices, { gap: 0.05 })).toHaveLength(4);
	});
});

describe('the gap that fights (#1531)', () => {
	it("is the rule's margin in depth steps, at the haze's edge, on foot", () => {
		// A 24-bit buffer, near 0.1 m: a step at 90 m is 90² / (0.1 · 2²⁴) m.
		expect(depthStep(90, FOOT_NEAR)).toBeCloseTo(8100 / (0.1 * 16777216), 9);
		expect(FIGHT_RANGE).toBe(CITY_LOOK.hazeRange[0]);
		expect(FIGHT_GAP).toBeCloseTo(STEPS_PER_LAYER * depthStep(FIGHT_RANGE, FOOT_NEAR), 9);
		// About 1.9 cm: wider than the 1 to 10 mm the checks missed.
		expect(FIGHT_GAP).toBeGreaterThan(0.018);
		expect(FIGHT_GAP).toBeLessThan(0.02);
	});

	it("holds from the mech's camera out past four hundred metres", () => {
		// The mech's near plane, 2.5 m (core/sdf1 CAMERA_NEAR): the same gap is
		// still four steps at 450 m.
		expect(STEPS_PER_LAYER * depthStep(450, CAMERA_NEAR)).toBeLessThan(FIGHT_GAP * 1.01);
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
