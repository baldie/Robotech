import { expect, it } from 'vitest';
import { TRUNK } from './breakables';
import { doorwaysNear } from './doorways';
import { groundSlabs, type GroundSlab } from './ground';
import type { CityLayout, Prop } from './layout';
import { groundAt } from './levels';
import { cityLayout } from './simCity';
import { PLANTER } from './solids';
import { unplantedTree } from './treeSpots';

/** How near a planter's box may come to a door's wall across its doorway: a pilot (0.6 m) and room to turn. */
const WAY_OUT = 1;
/** A lamp's foot, from its middle (m). */
const LAMP = 0.3;
/** Half the widest bench's span, from its middle (m): no end sticking into a planter. */
const BENCH = 1.3;

const at = (p: Prop) => `(${p.x.toFixed(1)}, ${p.z.toFixed(1)})`;
/** How far a planter's box, square to the grid, stands from (x, z): 0 or less inside. */
const from = (p: Prop, x: number, z: number) =>
	Math.max(Math.abs(p.x - x), Math.abs(p.z - z)) - PLANTER.half * p.size;

/** Is (x, z) on a slab as drawn: its polygon where it has one, else its rect? */
function covers(g: GroundSlab, x: number, z: number): boolean {
	if (x < g.x0 || x > g.x1 || z < g.z0 || z > g.z1) return false;
	const poly = g.poly;
	if (!poly) return true;
	let sign = 0;
	return poly.every(([ax, az], i) => {
		const [bx, bz] = poly[(i + 1) % poly.length]!;
		const c = Math.sign((bx - ax) * (z - az) - (bz - az) * (x - ax));
		if (c && sign && c !== sign) return false;
		sign ||= c;
		return true;
	});
}

/** Every street planter's real box (core/city/solids) that stands in a road, a doorway, a lamp, a tree, a bench or another planter. */
export function planterFaults(layout: CityLayout) {
	const planters = layout.props.filter((p) => p.kind === 'planter');
	const lamps = layout.props.filter((p) => p.kind === 'lamp');
	const unplanted = unplantedTree(layout);
	const trees = layout.props.filter((p) => p.kind === 'tree' && !unplanted(p));
	const benches = layout.props.filter((p) => p.kind === 'bench');
	const road: string[] = [];
	const doors: string[] = [];
	const lamp: string[] = [];
	const pairs: string[] = [];
	const tree: string[] = [];
	const bench: string[] = [];
	const slabs = groundSlabs(layout);
	planters.forEach((p, i) => {
		const h = PLANTER.half * p.size;
		const n = Math.ceil((2 * h) / 0.5);
		// The drawn ground under its box, a hair in from its edge: no paving or lawn there is road.
		const under = slabs.filter(
			(g) => g.x0 < p.x + h && g.x1 > p.x - h && g.z0 < p.z + h && g.z1 > p.z - h
		);
		let out = false;
		for (let a = 0; a <= n && !out; a++)
			for (let b = 0; b <= n && !out; b++) {
				const x = p.x + (h - 0.02) * ((2 * a) / n - 1),
					z = p.z + (h - 0.02) * ((2 * b) / n - 1);
				out = groundAt(layout, x, z) === 0 && !under.some((g) => covers(g, x, z));
			}
		if (out) road.push(at(p));
		for (const d of doorwaysNear(layout, p.x, p.z)) {
			// The box in the door's frame, against the strip a pilot walks out through.
			const s: number[] = [],
				o: number[] = [];
			for (const sx of [-h, h])
				for (const sz of [-h, h]) {
					const dx = p.x + sx - d.a[0],
						dz = p.z + sz - d.a[1];
					s.push(dx * d.u[0] + dz * d.u[1]);
					o.push(dx * d.out[0] + dz * d.out[1]);
				}
			if (
				Math.max(...s) > 0 &&
				Math.min(...s) < d.l &&
				Math.max(...o) > 0 &&
				Math.min(...o) < WAY_OUT
			)
				doors.push(`${at(p)} ${Math.min(...o).toFixed(2)} m`);
		}
		for (const l of lamps) if (l.y === p.y && from(p, l.x, l.z) < LAMP) lamp.push(at(p));
		for (const t of trees)
			if (t.y === p.y && from(p, t.x, t.z) < TRUNK * t.size) tree.push(`${at(p)} ${at(t)}`);
		for (const b of benches)
			if (b.y === p.y && from(p, b.x, b.z) < BENCH) bench.push(`${at(p)} ${at(b)}`);
		for (const q of planters.slice(i + 1))
			if (Math.max(Math.abs(p.x - q.x), Math.abs(p.z - q.z)) < h + PLANTER.half * q.size)
				pairs.push(`${at(p)} ${at(q)}`);
	});
	return { count: planters.length, road, doors, lamp, pairs, tree, bench };
}

/** #3549, #3778: a planter keeps off the road, the doorways, the lamps, the trees, the benches and the others. */
export function plantersClear(seeds: readonly number[]) {
	for (const seed of seeds)
		it(`stand clear of roads, doorways, lamps, trees, benches and each other, seed ${seed}`, () => {
			const { count, ...faults } = planterFaults(cityLayout('', seed));
			expect(count).toBeGreaterThan(50);
			expect(faults).toEqual({ road: [], doors: [], lamp: [], pairs: [], tree: [], bench: [] });
		}, 60_000);
}
