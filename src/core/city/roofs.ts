// What stands on Macross City's roofs (#337). From a Veritech the roofs are most
// of what you see, so each building gets its own mix: air-conditioning units in
// a few sizes, chillers, duct runs, stair and lift housings, water tanks (some
// on legs), aerials, dishes, edge railings, or next to nothing. The mix is a
// "recipe" picked per roof and kept different from the last few roofs laid
// down, which are the neighbours. The tallest towers also carry slow red
// warning lights (kind 'beacon', drawn by render/city/beacons.ts).
//
// Engine-free. It draws on its own generator, seeded from the city and the
// building, never on the layout's stream: dressing a roof differently moves
// no street, lot or building.
import { seeded } from '../breach/random';
import type { Building, Part, Prop, PropKind } from './layout';
import { HEADHOUSE, inset, partOutline, roofAccess, skylightBeside, type XZ } from './stairFrame';

/** Size of every roof prop at `size` 1, in its own frame: half-width x, half-depth z, height. */
export const ROOF_DIMS = {
	ac: { hx: 1.6, hz: 1.1, h: 2.4 },
	chiller: { hx: 2.6, hz: 1.3, h: 1.9 },
	/** Length is `size` x 10 m along x. */
	duct: { hx: 5, hz: 0.5, h: 2.4 },
	housing: { hx: 2.1, hz: 1.6, h: 3.2 },
	tank: { hx: 2, hz: 2, h: 5.5 },
	stilt: { hx: 1.8, hz: 1.8, h: 5.2 },
	dish: { hx: 0.9, hz: 0.9, h: 2.7 },
	aerial: { hx: 0.8, hz: 0.1, h: 7 },
	vent: { hx: 0.8, hz: 0.8, h: 1.6 },
	mast: { hx: 1.2, hz: 0.2, h: 8 }
} as const;

type Footed = keyof typeof ROOF_DIMS;

/** A railing is as tall as this, standing this far in from the roof's edge. */
export const RAIL_HEIGHT = 1.1;
export const RAIL_INSET = 0.5;
/** The rim round a parapeted roof (render/city/build draws it): its height and its width in from the edge. */
export const PARAPET = { height: 1.2, width: 0.6 } as const;

/**
 * The rails round a roof the stair comes up onto that has no parapet (#409):
 * one along every side, RAIL_INSET in from the edge, meeting at the corners.
 */
export function edgeRails(top: Part): { a: XZ; b: XZ }[] {
	const ring = inset(partOutline(top), RAIL_INSET);
	return ring.map((a, i) => ({ a, b: ring[(i + 1) % ring.length]! }));
}
/** The tallest roofs, and so the ones that carry warning lights. */
export const BEACON_FROM = 100;
/** Beacons: the light's height above a bare post's foot, and over a mast's tip. */
export const BEACON_LIFT = 1.4;
export const MAST_BEACON = 0.35;
/** The share of lit towers that get a corner light beside the mast's. */
export const SECOND_BEACON = 0.3;
/** Stub height under a post beacon. */
export const BEACON_POST = BEACON_LIFT - 0.3;

/** The recipes: each a weighted list of what its slots hold. */
const RECIPES: readonly (readonly (readonly [Footed, number])[])[] = [
	// Rows of air-conditioning units, small and large.
	[
		['ac', 8],
		['chiller', 1],
		['vent', 1]
	],
	// Ducting and the plant it feeds.
	[
		['duct', 2],
		['ac', 4],
		['vent', 2],
		['chiller', 1]
	],
	// Water: tanks, some up on legs.
	[
		['stilt', 2],
		['tank', 3],
		['ac', 3],
		['vent', 1]
	],
	// Aerials and dishes.
	[
		['aerial', 3],
		['dish', 3],
		['mast', 1],
		['ac', 3]
	],
	// Chillers and ducts: heavy plant.
	[
		['chiller', 3],
		['duct', 2],
		['ac', 4],
		['tank', 1]
	]
];
const RECIPE_NAMES = RECIPES.length;
/** One more: the roof with next to nothing on it. */
const BARE_RECIPE = RECIPE_NAMES;

interface Box {
	x0: number;
	x1: number;
	z0: number;
	z1: number;
}

/**
 * Which recipes the last roofs laid down used, newest last: the next roof
 * keeps off them, so neighbours do not match. Carried between calls.
 */
export type RoofMemory = number[];

/** Dress one building's roof: its props (the kinds above and the beacons). */
export function roofDressing(
	seed: number,
	index: number,
	b: Building,
	maxTop: number,
	memory: RoofMemory,
	domeColours: number
): Prop[] {
	const top = b.parts.at(-1)!;
	if (top.shape === 'wedge') return [];
	const rnd = seeded(Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(index + 7, 0x85ebca6b));
	const y = top.y1;
	const room = Math.min(maxTop - y, 12);
	const margin = Math.max(2.5, top.chamfer ?? 0);
	const cx = (top.x0 + top.x1) / 2,
		cz = (top.z0 + top.z1) / 2;
	const w = top.x1 - top.x0 - margin * 2;
	const d = top.z1 - top.z0 - margin * 2;
	const out: Prop[] = [];
	// The stair's headhouse (#409), where the stair comes up onto this roof: the
	// interior's own core, so it is placed first and everything else keeps off it
	// and the apron before its door. A roof without a parapet is railed all round.
	const access = roofAccess(seed, index, b);
	if (access) {
		const { house } = access;
		out.push({
			kind: 'headhouse',
			x: (house.x0 + house.x1) / 2,
			z: (house.z0 + house.z1) / 2,
			y,
			yaw: Math.atan2(access.out[0], access.out[1]),
			size: 1,
			height: HEADHOUSE,
			color: top.color
		});
		if (!b.parapet)
			for (const r of edgeRails(top)) {
				const dx = r.b[0] - r.a[0],
					dz = r.b[1] - r.a[1];
				out.push({
					kind: 'rail',
					x: (r.a[0] + r.b[0]) / 2,
					z: (r.a[1] + r.b[1]) / 2,
					y,
					yaw: Math.atan2(-dz, dx),
					size: Math.hypot(dx, dz),
					height: RAIL_HEIGHT,
					color: 9
				});
			}
	}
	if (w < 4 || d < 4) return out;
	const area = w * d;
	const round = top.shape === 'cylinder';

	// What already stands in the roof's middle, and where nothing else may.
	const taken: Box[] = access ? [{ ...access.house }, { ...access.apron }] : [];
	const block = (x: number, z: number, r: number) =>
		taken.push({ x0: x - r, x1: x + r, z0: z - r, z1: z + r });

	const fits = (box: Box) => {
		if (box.x0 < top.x0 + margin || box.x1 > top.x1 - margin) return false;
		if (box.z0 < top.z0 + margin || box.z1 > top.z1 - margin) return false;
		if (round) {
			// Every corner inside the roof's circle.
			const rx = (top.x1 - top.x0) / 2 - 1.5,
				rz = (top.z1 - top.z0) / 2 - 1.5;
			for (const px of [box.x0, box.x1])
				for (const pz of [box.z0, box.z1])
					if (((px - cx) / rx) ** 2 + ((pz - cz) / rz) ** 2 > 1) return false;
		}
		return !taken.some(
			(t) =>
				box.x0 < t.x1 + 0.7 && box.x1 > t.x0 - 0.7 && box.z0 < t.z1 + 0.7 && box.z1 > t.z0 - 0.7
		);
	};

	/** Stand one of the roof's kinds somewhere it fits; false if it would not. */
	const add = (
		kind: Footed,
		size: number,
		color = 8,
		at?: { x: number; z: number }
	): Prop | null => {
		const dim = ROOF_DIMS[kind];
		const height = dim.h * size;
		if (height > room) return null;
		for (let tries = 0; tries < 10; tries++) {
			const turned = rnd() < 0.5;
			const hx = (turned ? dim.hz : dim.hx) * size,
				hz = (turned ? dim.hx : dim.hz) * size;
			const x = at?.x ?? top.x0 + margin + hx + rnd() * Math.max(0, w - hx * 2);
			const z = at?.z ?? top.z0 + margin + hz + rnd() * Math.max(0, d - hz * 2);
			const box = { x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz };
			if (!fits(box)) {
				if (at) return null;
				continue;
			}
			taken.push(box);
			const p: Prop = {
				kind: kind as PropKind,
				x,
				z,
				y,
				yaw: turned ? Math.PI / 2 : 0,
				size,
				height,
				color
			};
			out.push(p);
			return p;
		}
		return null;
	};

	// The things the roof kinds already put in the middle.
	const yaw = rnd() < 0.5 ? 0 : Math.PI / 2;
	if (b.roof === 'glass') {
		const s0 = Math.min(w, d) * (0.3 + rnd() * 0.25);
		// In the middle; where the stair comes up there (#1259), beside its headhouse.
		const sky = access
			? skylightBeside(top, [access.house, access.apron], s0)
			: { x: cx, z: cz, s: s0 };
		if (sky) {
			const { x, z, s } = sky;
			out.push({
				kind: 'skylight',
				x,
				z,
				y,
				yaw,
				size: s,
				height: Math.min(s * 0.45, room),
				color: 5
			});
			block(x, z, s * 0.75);
		}
	}
	if (b.roof === 'dome') {
		// A dome on a low drum, in the middle: sized in metres, like the skylight.
		const r = Math.min(Math.min(w, d) * (0.28 + rnd() * 0.12), 16, (room - 1.5) / 0.75);
		if (r >= 3) {
			out.push({
				kind: 'dome',
				x: cx,
				z: cz,
				y,
				yaw,
				size: r,
				height: 1.5 + r * 0.75,
				color: (top.color + 3) % domeColours
			});
			block(cx, cz, r + 1);
		}
	}
	if (b.roof === 'pad') block(cx, cz, Math.min(w, d) * 0.36);

	// Which recipe: not the last two roofs'.
	const bare = b.roof === 'bare' && rnd() < 0.45;
	let recipe = bare ? BARE_RECIPE : Math.floor(rnd() * RECIPE_NAMES);
	if (!bare) {
		for (let tries = 0; tries < 6 && memory.slice(-2).includes(recipe); tries++)
			recipe = Math.floor(rnd() * RECIPE_NAMES);
	}
	memory.push(recipe);
	if (memory.length > 4) memory.shift();

	const unit = (): number => {
		// Three sizes of box: small, middling, large.
		const r = rnd();
		return r < 0.4 ? 0.55 + rnd() * 0.25 : r < 0.8 ? 0.95 + rnd() * 0.25 : 1.4 + rnd() * 0.5;
	};
	const sizeOf = (kind: Footed) => {
		switch (kind) {
			case 'ac':
				return unit();
			case 'duct':
				return 0.8 + rnd() * 1.4;
			case 'chiller':
				return 0.8 + rnd() * 0.5;
			case 'tank':
			case 'stilt':
				return 0.8 + rnd() * 0.5;
			case 'mast':
				return 0.8 + rnd() * 0.6;
			default:
				return 0.8 + rnd() * 0.4;
		}
	};
	const colourOf = (kind: Footed) =>
		kind === 'tank' || kind === 'stilt' ? 11 : kind === 'mast' ? 9 : 8;

	// A plant roof is the full mix; the rest carry a little of it.
	const plant = b.roof === 'plant' || b.roof === 'bare';
	const slots = bare
		? 0
		: plant
			? Math.min(7, 2 + Math.floor(area / 280))
			: b.roof === 'pad'
				? 1
				: 1 + (rnd() < 0.5 ? 1 : 0);
	const table = RECIPES[recipe] ?? [];
	const total = table.reduce((n, [, wt]) => n + wt, 0);
	for (let i = 0; i < slots; i++) {
		let r = rnd() * total;
		let kind: Footed = 'ac';
		for (const [k, wt] of table) {
			r -= wt;
			if (r <= 0) {
				kind = k;
				break;
			}
		}
		add(kind, sizeOf(kind), colourOf(kind));
	}

	// A stair and lift housing on the larger roofs, with its door.
	if (!access && !bare && area > 150 && rnd() < (plant ? 0.4 : 0.2))
		add('housing', 0.9 + rnd() * 0.4, 8);

	// Railings along an edge or two of a flat, rimless roof.
	if (!access && !b.parapet && top.shape === 'box' && b.roof !== 'pad' && rnd() < 0.2) {
		const sides = [0, 1, 2, 3].filter(() => rnd() < 0.5).slice(0, 2);
		for (const s of sides) {
			const alongX = s < 2;
			const len = (alongX ? top.x1 - top.x0 : top.z1 - top.z0) - 2 * (RAIL_INSET + 1);
			if (len < 6) continue;
			out.push({
				kind: 'rail',
				x: alongX ? cx : s === 2 ? top.x0 + RAIL_INSET : top.x1 - RAIL_INSET,
				z: alongX ? (s === 0 ? top.z0 + RAIL_INSET : top.z1 - RAIL_INSET) : cz,
				y,
				yaw: alongX ? 0 : Math.PI / 2,
				size: len,
				height: RAIL_HEIGHT,
				color: 9
			});
		}
	}

	// Warning lights on the tallest towers (#337): one on the mast, and now and then a
	// second on a corner post (David, 2026-12-09: three per roof was too many).
	if (y >= BEACON_FROM && room >= 9) {
		const mastSize = 1;
		const mast = add('mast', mastSize, 9);
		const phase = rnd();
		if (mast)
			out.push({
				kind: 'beacon',
				x: mast.x,
				z: mast.z,
				y,
				yaw: 0,
				size: phase,
				height: ROOF_DIMS.mast.h * mastSize + MAST_BEACON,
				color: 0
			});
		const reach = round ? 0.6 : 1;
		const hw = (top.x1 - top.x0) / 2 - (round ? 0 : 1.2 + (top.chamfer ?? 0));
		const hd = (top.z1 - top.z0) / 2 - (round ? 0 : 1.2 + (top.chamfer ?? 0));
		const corners = mast ? (rnd() < SECOND_BEACON ? 1 : 0) : 1;
		const first = rnd() < 0.5 ? -1 : 1;
		for (const s of [first].slice(0, corners))
			out.push({
				kind: 'beacon',
				x: cx + s * hw * reach * (round ? 0.707 : 1),
				z: cz + s * hd * reach * (round ? 0.707 : 1),
				y,
				yaw: 0,
				size: (phase + 0.31) % 1,
				height: BEACON_LIFT,
				color: 1
			});
	}
	return out;
}
