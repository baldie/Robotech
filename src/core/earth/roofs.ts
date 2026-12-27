/**
 * What stands on the Earth town's roofs, solid (#3299): since the Cyclone's armour
 * jumps, somebody gets up there. No stair of a town so low comes out on its roof,
 * so the insides (core/city/interior) build none of it, and a house whose inside
 * stands in for its shell had no lid under a slanted roof, no parapet and
 * nothing in the way of a tank.
 *
 * Engine-free, from the layout alone.
 */
import { SLAB } from '../city/interior';
import type { Building, CityLayout, Part } from '../city/layout';
import { PARAPET } from '../city/roofs';
import { PROP_SOLIDS, standing } from '../city/solids';
import { box, type Box } from '../collision/proxy';
import { localeOf } from '../world/locale';
import { partBox } from '../world/structure';

/** A slanted roof is laid in this many strips down its slope, each a slab that falls its own share of it. */
const STRIPS = 8;
const LAP = 0.01;
/** In from the walls' outside (m), so nobody going up beside one hits their head on it. */
const IN = 0.05;
/** Half as thick as a rail is, to whoever runs into it (m). */
const RAIL = 0.1;

const span = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box =>
	box(
		{ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 },
		{ x: (x1 - x0) / 2, y: (y1 - y0) / 2, z: (z1 - z0) / 2 }
	);

const within = (p: Part): Part => ({
	...p,
	...{ x0: p.x0 + IN, x1: p.x1 - IN, z0: p.z0 + IN, z1: p.z1 - IN }
});

/** The lid of a slanted roof: as thick as a floor all the way down, so the room under it keeps its height. */
function slantedLid(p: Part): Box[] {
	const { slope } = partBox(p);
	p = within(p);
	if (!slope) return [];
	const { axis, sign, drop } = slope;
	const [from, to] = axis === 'x' ? [p.x0, p.x1] : [p.z0, p.z1];
	const wide = (to - from) / STRIPS;
	const fall = drop / STRIPS;
	return Array.from({ length: STRIPS }, (_, k) => {
		// Each laps the next by a hair, on the one slope: a seam is no gap.
		const [a, b] = [from + k * wide - LAP, from + (k + 1) * wide + LAP];
		const lap = (LAP * drop) / (to - from);
		// How many strips down from the top edge it is.
		const top = p.y1 - fall * (sign > 0 ? k : STRIPS - 1 - k) + lap;
		const y0 = top - fall - SLAB;
		const lid = axis === 'x' ? span(a, b, y0, top, p.z0, p.z1) : span(p.x0, p.x1, y0, top, a, b);
		return { ...lid, slope: { axis, sign, drop: fall + 2 * lap } };
	});
}

/** The rim round a parapeted roof, as render/city/build draws it. */
function rim(top: Part): Box[] {
	const { x0, x1, z0, z1, y1 } = within(top);
	const { width: w, height: h } = PARAPET;
	return [
		span(x0, x1, y1, y1 + h, z0, z0 + w),
		span(x0, x1, y1, y1 + h, z1 - w, z1),
		span(x0, x0 + w, y1, y1 + h, z0 + w, z1 - w),
		span(x1 - w, x1, y1, y1 + h, z0 + w, z1 - w)
	];
}

const made = new WeakMap<CityLayout, readonly (readonly Box[])[]>();

/** Each building's, by its place in the layout; empty anywhere but in a small town: elsewhere the roof exit's. */
export function townRoofs(layout: CityLayout): readonly (readonly Box[])[] {
	if (!localeOf(layout).smallTown) return [];
	let all = made.get(layout);
	if (all) return all;
	const holds = ({ lot }: Building, x: number, z: number) =>
		x > lot.x0 && x < lot.x1 && z > lot.z0 && z < lot.z1;
	const out = layout.buildings.map((b): Box[] => {
		const top = b.parts.at(-1)!;
		return [...slantedLid(top), ...(b.parapet ? rim(top) : [])];
	});
	for (const p of layout.props) {
		const rule = PROP_SOLIDS[p.kind];
		if (rule.by !== 'roof' && p.kind !== 'rail') continue;
		const on = out[layout.buildings.findIndex((b) => holds(b, p.x, p.z))];
		if (rule.by === 'roof') on?.push(...rule.shape(p));
		else on?.push(standing(p.x, p.z, p.yaw, p.size / 2, RAIL, p.y, p.y + p.height));
	}
	made.set(layout, (all = out));
	return all;
}
