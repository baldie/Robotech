// What ruins.test.ts (a few seeds) and ruins.sweep.test.ts (many) both hold the
// Earth town's standing ruins to (#3405).
import { expect } from 'vitest';
import { streetDoorsOf } from '../city/interior';
import { itemSize } from '../city/kits';
import { SIDEWALK, type Building, type Rect } from '../city/layout';
import { placeRect } from '../city/prefabs';
import { middleOf } from './homeBlocks';
import { garagePlan, within } from './garage';
import { atMesa } from './mesa';
import { leftBarricades } from './debris';
import { RUIN_ROSTER } from './ruinBlocks';
import { isRuinId, RUIN_IDS, type RuinId } from './ruinPlans';
import { TOWN, townLayout } from './town';
import { truckBoxes } from './trucks';

const overlaps = (a: Rect, b: Rect, pad = 0) =>
	a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.z0 < b.z1 + pad && a.z1 > b.z0 - pad;

/** A point in a ruin's pack frame (un-negated x, front +z), placed into the world. */
export function ruinPoint(
	b: Building,
	x: number,
	y: number,
	z: number
): { readonly x: number; readonly y: number; readonly z: number } {
	const p = b.prefab!;
	const r = placeRect({ x0: x, x1: x, z0: z, z1: z }, p.x, p.z, p.yaw);
	return { x: r.x0, y: p.y + y, z: r.z0 };
}

/** Every standing ruin in `seed`'s town: outside the middle blocks, every kind present, blocking nothing. */
export function checkRuins(seed: number): string[] {
	const layout = townLayout(seed);
	const bad: string[] = [];
	const ruins = layout.buildings
		.map((b, id) => ({ b, id }))
		.filter(({ b }) => b.prefab && isRuinId(b.prefab.id));
	if (ruins.length !== RUIN_ROSTER.length)
		bad.push(`seed ${seed}: expected ${RUIN_ROSTER.length} standing ruins, got ${ruins.length}`);

	const kinds = new Set(ruins.map(({ b }) => b.prefab!.id as RuinId));
	for (const id of RUIN_IDS)
		if (!kinds.has(id)) bad.push(`seed ${seed}: missing standing ruin kind ${id}`);

	const sides = layout.streets.filter((s) => s.axis === 'z');
	const middle = middleOf(sides);
	const roads = layout.streets.map((s): Rect => {
		const half = s.width / 2 + SIDEWALK - 0.02;
		return s.axis === 'x'
			? { x0: s.from, x1: s.to, z0: s.at - half, z1: s.at + half }
			: { x0: s.at - half, x1: s.at + half, z0: s.from, z1: s.to };
	});
	const houses = layout.buildings
		.map((b, id) => ({ b, id }))
		.filter(({ b }) => !b.prefab || !isRuinId(b.prefab.id));
	const barricades = leftBarricades(layout, []);

	for (const { b, id } of ruins) {
		const tag = `seed ${seed}, ${b.prefab!.id} (#${id})`;
		// Outside the middle blocks.
		if (overlaps(b.lot, middle)) bad.push(`${tag}: overlaps middle blocks`);
		// Off every road and sidewalk.
		for (const r of roads) if (overlaps(b.lot, r)) bad.push(`${tag}: overlaps a street`);
		// Clear of every house and every house's street doors.
		for (const h of houses) {
			if (overlaps(b.lot, h.b.lot, TOWN.gap - 0.01)) bad.push(`${tag}: too close to house ${h.id}`);
			for (const d of streetDoorsOf(layout, h.id)) {
				const dx = (d.a[0] + d.b[0]) / 2 + d.out[0] * 1.5;
				const dz = (d.a[1] + d.b[1]) / 2 + d.out[1] * 1.5;
				if (dx > b.lot.x0 - 1 && dx < b.lot.x1 + 1 && dz > b.lot.z0 - 1 && dz < b.lot.z1 + 1)
					bad.push(`${tag}: blocks door of house ${h.id}`);
			}
		}
		// Clear of every garage and its drive.
		for (const g of layout.garages ?? []) {
			const plan = garagePlan(g);
			const mx = (b.lot.x0 + b.lot.x1) / 2;
			const mz = (b.lot.z0 + b.lot.z1) / 2;
			if (within(plan, mx, mz, Math.hypot(b.lot.x1 - b.lot.x0, b.lot.z1 - b.lot.z0) / 2))
				bad.push(`${tag}: overlaps a garage`);
		}
		// Clear of every truck.
		for (const t of layout.trucks ?? []) {
			for (const tb of truckBoxes(t).body) {
				const r: Rect = {
					x0: tb.center.x - tb.half.x,
					x1: tb.center.x + tb.half.x,
					z0: tb.center.z - tb.half.z,
					z1: tb.center.z + tb.half.z
				};
				if (overlaps(b.lot, r, 1)) bad.push(`${tag}: overlaps a truck`);
			}
		}
		// Clear of every Flower of Life patch.
		for (const f of layout.flowers ?? []) {
			const r: Rect = { x0: f.x - 1.5, x1: f.x + 1.5, z0: f.z - 1.5, z1: f.z + 1.5 };
			if (overlaps(b.lot, r)) bad.push(`${tag}: overlaps a Flower of Life`);
		}
		// Clear of every street barricade.
		for (const bar of barricades) {
			const [w, , d] = itemSize(bar.item);
			const half = (Math.max(w, d) * bar.scale) / 2;
			const r: Rect = {
				x0: bar.x - half,
				x1: bar.x + half,
				z0: bar.z - half,
				z1: bar.z + half
			};
			if (overlaps(b.lot, r)) bad.push(`${tag}: overlaps a street barricade`);
		}
		// Clear of the mesa.
		const mx = (b.lot.x0 + b.lot.x1) / 2;
		const mz = (b.lot.z0 + b.lot.z1) / 2;
		if (atMesa(mx, mz, Math.hypot(b.lot.x1 - b.lot.x0, b.lot.z1 - b.lot.z0) / 2))
			bad.push(`${tag}: overlaps the mesa`);
	}
	return bad;
}

export { expect };
