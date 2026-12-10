/**
 * The city's raised ground (#483): the paving of every block (its sidewalks)
 * up at the kerb, the parks' lawns and the boulevard's planted median, as
 * render/city/build draws them over the road. The collision proxies have only
 * the road under them, so anything that must lie on the ground a player sees
 * (a bullet hole) needs these too, and the pilot on foot stands on them
 * (`footGround`, #592). Engine-free; build.ts lays its ground from this list,
 * so the two cannot drift.
 */
import { box, type Box } from '../collision/proxy';
import { CITY, type CityLayout } from './layout';
import { groundAt, levelsOf } from './levels';

/** The top of a block's paving: a kerb's height over the road. */
export const KERB = 0.25;
/** How far a park's lawn stands over its ground. */
export const LAWN = 0.35;
/** The median's planter, from the road. */
export const MEDIAN_TOP = 0.6;
/**
 * The median's hidden step for the pilot on foot (#592): the planter stands
 * MEDIAN_TOP straight up from the road, over the pilot's step-up (0.45 m), so
 * its rim this wide (m) is a step this high, inside the planter, and the pilot
 * steps up onto it the way it steps up a kerb. Wider than the pilot's radius
 * (0.3 m), so its middle comes over the step before the planter's top stops it.
 */
export const MEDIAN_STEP = { width: 0.4, top: 0.3 } as const;
/** A median is laid in pieces this long, from 6 m in at either end of its street. */
const MEDIAN_PIECE = 300;

export interface GroundSlab {
	readonly kind: 'paving' | 'park' | 'median';
	readonly x0: number;
	readonly x1: number;
	readonly y0: number;
	readonly y1: number;
	readonly z0: number;
	readonly z1: number;
	/** The point build.ts files it under (its tile): the middle, but the esplanade's west edge. */
	readonly at: readonly [number, number];
}

/** Whether the block whose corner is (x0, z0) is a terrace (core/city/levels): its own deck, no paving. */
function raisedBlock(layout: CityLayout, x0: number, z0: number): boolean {
	return levelsOf(layout).terraces.some(
		(t) => Math.abs(t.x0 - x0) < 0.01 && Math.abs(t.z0 - z0) < 0.01
	);
}

/**
 * Every slab of raised ground, in the order build.ts lays them: each block's
 * paving (not a terrace's), each park's lawn (on its terrace if it has one),
 * the median in pieces, and the esplanade by the window wall in three.
 */
export function groundSlabs(layout: CityLayout): GroundSlab[] {
	const out: GroundSlab[] = [];
	const along = layout.streets.filter((s) => s.axis === 'x').sort((a, b) => a.at - b.at);
	const across = layout.streets.filter((s) => s.axis === 'z').sort((a, b) => a.at - b.at);
	for (let i = 0; i + 1 < across.length; i++) {
		for (let k = 0; k + 1 < along.length; k++) {
			const x0 = across[i]!.at + across[i]!.width / 2;
			const x1 = across[i + 1]!.at - across[i + 1]!.width / 2;
			const z0 = along[k]!.at + along[k]!.width / 2;
			const z1 = along[k + 1]!.at - along[k + 1]!.width / 2;
			// A raised block is its terrace or deck (core/city/levels).
			if (groundAt(layout, (x0 + x1) / 2, (z0 + z1) / 2) > 0 && raisedBlock(layout, x0, z0))
				continue;
			out.push({
				kind: 'paving',
				x0,
				x1,
				y0: 0,
				y1: KERB,
				z0,
				z1,
				at: [(x0 + x1) / 2, (z0 + z1) / 2]
			});
		}
	}
	for (const o of layout.open) {
		if (o.kind !== 'park') continue;
		// On a terrace or a deck: the lawn on its top.
		const y = groundAt(layout, (o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2) || KERB;
		out.push({
			kind: 'park',
			x0: o.x0,
			x1: o.x1,
			y0: y,
			y1: y + LAWN,
			z0: o.z0,
			z1: o.z1,
			at: [(o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2]
		});
	}
	for (const s of layout.streets.filter((m) => m.median > 0)) {
		for (let x = s.from; x < s.to; x += MEDIAN_PIECE) {
			const end = Math.min(s.to, x + MEDIAN_PIECE);
			out.push({
				kind: 'median',
				x0: x + 6,
				x1: end - 6,
				y0: 0,
				y1: MEDIAN_TOP,
				z0: s.at - s.median / 2,
				z1: s.at + s.median / 2,
				at: [(x + end) / 2, s.at]
			});
		}
	}
	// The esplanade by the window wall.
	const end = across.at(-1)!;
	const from = end.at + end.width / 2;
	const { x1, z0, z1 } = CITY;
	for (let k = 0; k < 3; k++) {
		const za = z0 + ((z1 - z0) * k) / 3,
			zb = z0 + ((z1 - z0) * (k + 1)) / 3;
		out.push({
			kind: 'paving',
			x0: from,
			x1,
			y0: 0,
			y1: KERB,
			z0: za,
			z1: zb,
			at: [from + 1, (za + zb) / 2]
		});
	}
	return out;
}

const span = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box =>
	box(
		{ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 },
		{ x: (x1 - x0) / 2, y: (y1 - y0) / 2, z: (z1 - z0) / 2 }
	);

/**
 * What the pilot on foot stands on of the raised ground (#592): every slab as
 * a box, so the feet are on the sidewalk, the lawn and the median's grass, not
 * on the road under them. The median is two: the planter at its rim, MEDIAN_STEP
 * high, and its middle at MEDIAN_TOP, so it is stepped onto, never a wall.
 * Only the pilot's: the machines' collision (core/city/biome cityProxies) is
 * unchanged.
 */
export function footGround(layout: CityLayout): Box[] {
	const out: Box[] = [];
	for (const g of groundSlabs(layout)) {
		if (g.kind !== 'median') {
			out.push(span(g.x0, g.x1, g.y0, g.y1, g.z0, g.z1));
			continue;
		}
		const w = MEDIAN_STEP.width;
		out.push(span(g.x0, g.x1, g.y0, g.y0 + MEDIAN_STEP.top, g.z0, g.z1));
		out.push(span(g.x0 + w, g.x1 - w, g.y0, g.y1, g.z0 + w, g.z1 - w));
	}
	return out;
}
