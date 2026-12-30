// What houses.test.ts (one town) and houses.sweep.test.ts (many) both hold the
// insides of the Earth town's houses to (#2892).
import { createInteriors, type Interior, type XZ } from '../city/interior';
import { isShell, itemSize } from '../city/kits';
import { furnishOfficeFloor, planOfficeFloor, siteOf } from '../city/office';
import { shopFitOf } from '../city/shopFit';
import { furnitureBoxes } from '../onfoot/furniture';
import { walkable } from '../city/walkable.checks';
import { isRuinId } from './ruinPlans';
import { TOWN, townLayout } from './town';

/** Half the pilot's width, and the grid a house is walked on (m). */
const BODY = 0.3;
const CELL = 0.25;

/** What stands or lies on floor `k` as the pilot meets it, by the doors it cuts off from the stair. */
export function doorsCutOff(inside: Interior, k: number): string[] {
	const floor = inside.floors[k]!;
	const bare = walkable(inside, k, []);
	const from = bare.near(inside.stair.door);
	const open = bare.reach(from);
	const boxes = furnitureBoxes(inside, k);
	const solid = (x: number, z: number) =>
		boxes.some((b) => {
			const c = b.orientation.w ** 2 - b.orientation.y ** 2,
				s = 2 * b.orientation.w * b.orientation.y;
			const dx = x - b.center.x,
				dz = z - b.center.z;
			const u = Math.max(0, Math.abs(dx * c - dz * s) - b.half.x),
				v = Math.max(0, Math.abs(dx * s + dz * c) - b.half.z);
			return Math.hypot(u, v) < BODY;
		});
	// The bare floor's own walk, less what a box takes: the same grid.
	const xs = floor.outline.map((p) => p[0]),
		zs = floor.outline.map((p) => p[1]);
	const x0 = Math.min(...xs),
		z0 = Math.min(...zs);
	const nx = Math.ceil((Math.max(...xs) - x0) / CELL),
		nz = Math.ceil((Math.max(...zs) - z0) / CELL);
	const free = (n: number) =>
		!!open[n] && !solid(x0 + ((n % nx) + 0.5) * CELL, z0 + (Math.floor(n / nx) + 0.5) * CELL);
	const seen = new Set<number>([from]);
	for (const n of seen)
		for (const [d, ok] of [
			[1, n % nx < nx - 1],
			[-1, n % nx > 0],
			[nx, n < nx * (nz - 1)],
			[-nx, n >= nx]
		] as const)
			if (ok && !seen.has(n + d) && free(n + d)) seen.add(n + d);
	const bad: string[] = [];
	const site = siteOf(inside, floor);
	for (const w of site.walls) {
		const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1;
		const u: XZ = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l];
		for (const g of w.gaps)
			for (const s of [1, -1]) {
				const m = (g.from + g.to) / 2;
				const off = w.thickness / 2 + 0.55;
				const at: XZ = [w.a[0] + u[0] * m - u[1] * off * s, w.a[1] + u[1] * m + u[0] * off * s];
				const n = bare.near(at);
				// Outside, for a street door.
				if (n < 0) continue;
				if (!open[n]) bad.push(`the walls cut off a door at ${at.map((v) => v.toFixed(1)).join()}`);
				else if (!seen.has(n)) bad.push(`a door at ${at.map((v) => v.toFixed(1)).join()}`);
			}
	}
	return bad;
}

/** Every house of `seed`'s town: homes with rooms and windows, nothing of an office's, every door reached. */
export function checkHouses(seed: number): string[] {
	const layout = townLayout(seed);
	const interiors = createInteriors(layout, TOWN.houses);
	const bad: string[] = [];
	layout.buildings.forEach((b, id) => {
		if (b.prefab && isRuinId(b.prefab.id)) return;
		const inside = interiors.interiorFor(id);
		const uses = new Set<string>();
		inside.floors.forEach((f, k) => {
			const at = `seed ${seed}, house ${id}, floor ${k}`;
			const plan = planOfficeFloor(inside, k);
			for (const u of plan.uses.values()) uses.add(u);
			if (f.lights.length) bad.push(`${at}: a ceiling light`);
			if (!f.perimeter.some((w) => w.glass.length)) bad.push(`${at}: no window`);
			for (const d of doorsCutOff(inside, k)) bad.push(`${at}: ${d}`);
			for (const p of [...furnishOfficeFloor(inside, k), ...shopFitOf(inside, k)]) {
				if (
					/^(vending|furniture)\//.test(p.item) ||
					(!b.office && /office\/(desk|monitor|chair)/.test(p.item))
				)
					bad.push(`${at}: ${p.item} in a house`);
				if (isShell(p.item)) continue;
				// Down, it rests on its depth, and its height lies along the floor.
				if (p.tip && Math.abs((p.rise ?? 0) - itemSize(p.item)[2] / 2) > 1e-6)
					bad.push(`${at}: ${p.item} down, not on the floor`);
			}
			// Every inside wall that meets an outer one meets it between two windows.
			// (But the pack's own homes', #2912, which stand where it built them.)
			for (const w of f.rooms ? [] : f.walls.filter((q) => q.kind === 'partition'))
				for (const end of [w.a, w.b])
					for (const o of f.perimeter) {
						const l = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]);
						const d: XZ = [(o.b[0] - o.a[0]) / l, (o.b[1] - o.a[1]) / l];
						const q: XZ = [end[0] - o.a[0], end[1] - o.a[1]];
						const u = q[0] * d[0] + q[1] * d[1];
						if (Math.abs(q[0] * d[1] - q[1] * d[0]) > 0.5) continue;
						if (o.glass.some((g) => u > g.u0 && u < g.u1))
							bad.push(`${at}: a wall across a window`);
					}
		});
		if (!b.parts[0]!.shops && !b.office)
			for (const u of ['living', 'kitchen'])
				if (!uses.has(u)) bad.push(`seed ${seed}, house ${id}: no ${u}`);
	});
	return bad;
}
