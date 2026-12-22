/**
 * UN Spacy stores round each depot's blockhouse (#1213, the city upgrade's N4,
 * spec section G). Since #1074 a depot is a squat blockhouse on an open apron,
 * its room underground; a few stores along the apron's edges make it read as
 * a depot from the street and the air: a site office and a blue container, a
 * generator, fuel drums and jerry cans, pallets and crates, a radio mast, a
 * floodlight, a parked truck, and a UN-blue flag by the blockhouse's front.
 * The `depotstores` kit (tools/assets/kits.ts): EH98's Military Checkpoint
 * pack and the Supermarket's boxed pallet. Nothing zombie, no quarantine or
 * decon piece, no barbed wire, no APC, no hazard barrel.
 *
 * Where (the apron's frame: along its street front, and in from it):
 *  - in rows along the lot's two sides and its back, backs to the edge,
 *    fronts inward, each row a group of things that belong together;
 *  - never on the painted roundel, and a Guardian's landing room round it
 *    (`landing`), clear;
 *  - never against the blockhouse, nor in front of its blast door: the front
 *    strip either side of it stays open, but for the flag pole by its corner.
 *
 * Variety: which rows, on which edge, from which end, and the odd piece left
 * out, on its own stream (`seed * k + issue`, as core/city/relief): no street,
 * lot or pickup moves. Each apron's triangles stay under `cap`.
 *
 * Pieces go with their depot when it falls (`building`, render/city/depotStoresView
 * and the foot world's boxes), and the big ones are solid to the pilot on foot
 * (`solid`, core/world/city): the containers, the generator, the truck, the
 * mast's pole, the floodlight and the pallets. Small things are kicked through.
 *
 * Engine-free and seeded. Sizes and choices are silhouettes and pacing guesses (Taste.md).
 */
import { seeded } from '../breach/random';
import { box, type Box } from '../collision/proxy';
import { apronRoundel, BUNKER, bunkersOf, lotSpan, type Bunker } from './bunker';
import type { Placement } from './dressing';
import { groundTop } from './ground';
import { itemSize, itemTriangles, type DepotStore, type ItemRef } from './kits';
import type { CityLayout, Rect } from './layout';

/** The tuning, one place. Silhouettes and pacing guesses, not yet seen by David (Taste.md). */
export const DEPOT_STORES = {
	/** Triangles at most on one apron (the spec's N4 estimate). */
	cap: 8000,
	/** Kept in from the lot's sides and back (m). */
	edge: 0.6,
	/** Kept clear round the blockhouse's sides and back (m). */
	house: 2,
	/** The open strip before the blockhouse: this far either side of it, this deep from the front (m). */
	frontSide: 3,
	frontDeep: 4,
	/** A Guardian's landing room: this far round the roundel's middle at least (m), and past its rim. */
	landing: 8,
	landingPad: 1.5,
	/** Between two pieces of a row (m), and between two rows. */
	gap: 0.5,
	rowGap: 1.5,
	/** A row is tried this often along its edge (m). */
	step: 0.5,
	/** The flag pole: this far out past the blockhouse's side, this far in from the front (m). */
	flagOut: 1.4,
	flagIn: 1.2,
	/** The chance each optional row is laid. */
	chance: { truck: 0.75, container: 0.8, floodlight2: 0.5, ammo: 0.7 } as const
} as const;

/** The stores as their kit's items. */
const ITEM = (id: DepotStore): ItemRef => `depotstores/${id}`;

/** Solid to the pilot on foot: these items' boxes (in the item's own frame, its foot at 0). */
const SOLID: Partial<Record<DepotStore, (w: number, h: number, d: number) => Box[]>> = {
	office: (w, _h, d) => [
		box({ x: 0, y: 1.3, z: -0.16 }, { x: w / 2 - 0.2, y: 1.3, z: d / 2 - 0.3 })
	],
	container: (w, h, d) => [box({ x: 0, y: h / 2, z: 0 }, { x: w / 2, y: h / 2, z: d / 2 })],
	generator: (w, h, d) => [box({ x: 0, y: h / 2, z: 0 }, { x: w / 2, y: h / 2, z: d / 2 })],
	truck: (w, h, d) => [box({ x: 0, y: h / 2, z: 0 }, { x: w / 2, y: h / 2, z: d / 2 })],
	pallet: (w, h, d) => [box({ x: 0, y: h / 2, z: 0 }, { x: w / 2, y: h / 2, z: d / 2 })],
	boxes: (w, h, d) => [box({ x: 0, y: h / 2, z: 0 }, { x: w / 2, y: h / 2, z: d / 2 })],
	// Its pole and its cabinet, not the guys' air (the pack's pole sits 0.85 m forward of the footprint's middle).
	mast: () => [
		box({ x: 0, y: 4, z: 0.8 }, { x: 0.25, y: 4, z: 0.25 }),
		box({ x: 0.9, y: 0.5, z: 0.85 }, { x: 0.3, y: 0.5, z: 0.42 })
	],
	// The trailer and its lamp pole.
	floodlight: () => [
		box({ x: 0.15, y: 0.65, z: 0 }, { x: 1.2, y: 0.65, z: 0.65 }),
		box({ x: 0.75, y: 3.9, z: 0 }, { x: 0.1, y: 2.7, z: 0.1 })
	]
};

/** One store on an apron. */
export interface StorePiece {
	/** The depot's building: the piece goes when it falls (#454). */
	readonly building: number;
	readonly placement: Placement;
	/** Solid to the pilot on foot (core/world/city DRESSING). */
	readonly solid: boolean;
}

/** A row of stores along an edge: the items, in order, and how its pieces lie. */
interface Row {
	readonly items: readonly DepotStore[];
	/** Only at an edge's end: in a corner. */
	readonly corner?: boolean;
}

/** The rows an apron may take, the always-laid first. */
function rowsFor(rnd: () => number): Row[] {
	const c = DEPOT_STORES.chance;
	const rows: Row[] = [
		{ items: ['mast'], corner: true },
		{ items: ['office', 'generator', 'drum', 'drum', 'can'] },
		{ items: ['floodlight'], corner: true }
	];
	if (rnd() < c.truck) rows.push({ items: ['truck'] });
	if (rnd() < c.container) rows.push({ items: ['container', 'pallet', 'boxes', 'crate'] });
	if (rnd() < c.ammo) rows.push({ items: ['ammo', 'ammo', 'crate'] });
	if (rnd() < c.floodlight2) rows.push({ items: ['floodlight'], corner: true });
	// Now and then a pallet or a can less: left in a hurry.
	return rows.map((r) =>
		r.items.length > 3 && rnd() < 0.3 ? { ...r, items: r.items.slice(0, -1) } : r
	);
}

/** An edge of the apron in its frame (u along the front, v in from it): from a to b, its inside on `n`. */
interface Edge {
	readonly a: readonly [number, number];
	readonly dir: readonly [number, number];
	readonly n: readonly [number, number];
	readonly length: number;
}

interface LocalRect {
	readonly u0: number;
	readonly u1: number;
	readonly v0: number;
	readonly v1: number;
}

const overlaps = (a: LocalRect, b: LocalRect, pad = 0) =>
	a.u0 < b.u1 + pad && b.u0 < a.u1 + pad && a.v0 < b.v1 + pad && b.v0 < a.v1 + pad;

/** Whether `r` lies inside `o`. */
const inside = (r: LocalRect, o: LocalRect) =>
	r.u0 >= o.u0 - 1e-9 && r.u1 <= o.u1 + 1e-9 && r.v0 >= o.v0 - 1e-9 && r.v1 <= o.v1 + 1e-9;

/** An item's footprint along its edge (w) and in from it (d): the truck lies along it. */
function footprint(id: DepotStore): { w: number; d: number; along: boolean } {
	const [x, , z] = itemSize(ITEM(id));
	const along = id === 'truck';
	return along ? { w: z, d: x, along } : { w: x, d: z, along };
}

/** A bunker's apron in its own frame, and how a point and a heading go to the world. */
export interface ApronFrame {
	readonly length: number;
	readonly depth: number;
	/** The world point at (u along the front, v in from it). */
	at(u: number, v: number): { x: number; z: number };
	/** The yaw (0 = +z) that faces the local heading (du, dv). */
	yaw(du: number, dv: number): number;
}

export function apronFrame(b: Bunker): ApronFrame {
	const o = b.out;
	const s: readonly [number, number] = [o[1], -o[0]];
	const front: Rect = b.foot;
	const side = o[0] < 0 ? 'x0' : o[0] > 0 ? 'x1' : o[1] < 0 ? 'z0' : 'z1';
	const { length, depth } = lotSpan(front, side);
	const onZ = o[0] === 0;
	const mid: readonly [number, number] = onZ
		? [(front.x0 + front.x1) / 2, o[1] < 0 ? front.z0 : front.z1]
		: [o[0] < 0 ? front.x0 : front.x1, (front.z0 + front.z1) / 2];
	return {
		length,
		depth,
		at: (u, v) => ({ x: mid[0] + s[0] * u - o[0] * v, z: mid[1] + s[1] * u - o[1] * v }),
		yaw: (du, dv) => Math.atan2(s[0] * du - o[0] * dv, s[1] * du - o[1] * dv)
	};
}

/** The stores on one bunker's apron, `building` its depot's, drawn from `rnd`. */
export function apronStores(
	layout: CityLayout,
	building: number,
	b: Bunker,
	rnd: () => number,
	t = DEPOT_STORES
): StorePiece[] {
	const f = apronFrame(b);
	const L = f.length,
		D = f.depth;
	const hw = BUNKER.houseWidth / 2;
	const room: LocalRect = { u0: -L / 2 + t.edge, u1: L / 2 - t.edge, v0: t.edge, v1: D - t.edge };
	// What nothing stands on: the blockhouse and round it, the open front either side, the landing room.
	const mark = apronRoundel(b);
	const markV = (BUNKER.houseDepth + D) / 2;
	const land = Math.max(t.landing, mark.r + t.landingPad);
	const keepOuts: LocalRect[] = [
		{ u0: -hw - t.house, u1: hw + t.house, v0: -Infinity, v1: BUNKER.houseDepth + t.house },
		{ u0: -hw - t.frontSide, u1: hw + t.frontSide, v0: -Infinity, v1: t.frontDeep },
		{ u0: -land, u1: land, v0: markV - land, v1: markV + land }
	];
	const taken: LocalRect[] = [];
	const out: StorePiece[] = [];
	let triangles = 0;
	const place = (id: DepotStore, u: number, v: number, du: number, dv: number) => {
		const at = f.at(u, v);
		const item = ITEM(id);
		out.push({
			building,
			solid: !!SOLID[id],
			placement: {
				item,
				x: at.x,
				y: groundTop(layout, at.x, at.z),
				z: at.z,
				yaw: f.yaw(du, dv),
				scale: 1,
				prop: -1
			}
		});
		triangles += itemTriangles(item);
	};

	// The flag pole by the blockhouse's front corner, its front to the street.
	const flagSide = rnd() < 0.5 ? -1 : 1;
	const flag = { u: flagSide * (hw + t.flagOut), v: t.flagIn };
	if (inside({ u0: flag.u - 0.3, u1: flag.u + 0.3, v0: flag.v - 0.3, v1: flag.v + 0.3 }, room)) {
		place('flag', flag.u, flag.v, 0, -1);
		taken.push({ u0: flag.u - 0.5, u1: flag.u + 0.5, v0: flag.v - 0.5, v1: flag.v + 0.5 });
	}

	// The edges: the lot's two sides, from the front, and its back; each from either end, by the draw.
	const edges: Edge[] = [
		{ a: [room.u0, room.v0], dir: [0, 1], n: [1, 0], length: room.v1 - room.v0 },
		{ a: [room.u1, room.v0], dir: [0, 1], n: [-1, 0], length: room.v1 - room.v0 },
		{ a: [room.u0, room.v1], dir: [1, 0], n: [0, -1], length: room.u1 - room.u0 }
	];
	for (const row of rowsFor(rnd)) {
		const items = row.items;
		const feet = items.map(footprint);
		const run = feet.reduce((s, p) => s + p.w, 0) + t.gap * (items.length - 1);
		const cost = items.reduce((s, id) => s + itemTriangles(ITEM(id)), 0);
		if (triangles + cost > t.cap) continue;
		const first = Math.floor(rnd() * edges.length);
		const fromEnd = rnd() < 0.5;
		let laid = false;
		for (let k = 0; k < edges.length && !laid; k++) {
			const e = edges[(first + k) % edges.length]!;
			const span = e.length - run;
			if (span < 0) continue;
			const stops = Math.floor(span / t.step);
			const offsets = Array.from({ length: stops + 1 }, (_, i) => i * t.step);
			if (fromEnd) offsets.reverse();
			// A corner piece tries the edge's two ends first, then anywhere along it (a narrow lot's).
			if (row.corner) offsets.unshift(...(fromEnd ? [span, 0] : [0, span]));
			for (const off of offsets) {
				// Each piece's rect, back to the edge, in a run from `off`.
				let along = off;
				const rects = feet.map((p) => {
					const c0 = along,
						c1 = along + p.w;
					along = c1 + t.gap;
					const pa = [e.a[0] + e.dir[0] * c0, e.a[1] + e.dir[1] * c0];
					const pb = [e.a[0] + e.dir[0] * c1 + e.n[0] * p.d, e.a[1] + e.dir[1] * c1 + e.n[1] * p.d];
					return {
						u0: Math.min(pa[0]!, pb[0]!),
						u1: Math.max(pa[0]!, pb[0]!),
						v0: Math.min(pa[1]!, pb[1]!),
						v1: Math.max(pa[1]!, pb[1]!)
					};
				});
				const whole: LocalRect = {
					u0: Math.min(...rects.map((r) => r.u0)),
					u1: Math.max(...rects.map((r) => r.u1)),
					v0: Math.min(...rects.map((r) => r.v0)),
					v1: Math.max(...rects.map((r) => r.v1))
				};
				if (!inside(whole, room)) continue;
				if (keepOuts.some((o) => overlaps(whole, o))) continue;
				if (taken.some((o) => overlaps(whole, o, t.rowGap))) continue;
				rects.forEach((r, i) => {
					const p = feet[i]!;
					// Its front inward; the truck along the edge, its nose toward the street where it can.
					const face: readonly [number, number] = p.along
						? e.dir[1] !== 0
							? [0, -1]
							: e.dir
						: e.n;
					place(items[i]!, (r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2, face[0], face[1]);
				});
				taken.push(whole);
				laid = true;
				break;
			}
		}
	}
	return out;
}

/** The stream every depot's stores are drawn from (#1213): its own, so nothing else moves. */
export const storeSeed = (seed: number) => (seed * 7919 + 1213) >>> 0;

/** Every depot's stores in a city (#1213): none in a city without bunkers (`?depot=shed`, `?repair=off`). */
export function depotStores(layout: CityLayout): StorePiece[] {
	const rnd = seeded(storeSeed(layout.seed));
	return bunkersOf(layout).flatMap(({ building, bunker }) =>
		apronStores(layout, building, bunker, rnd)
	);
}

/** A store's boxes in the world, solid to the pilot on foot: none for the small things. */
export function storeBoxes(piece: StorePiece): Box[] {
	const id = piece.placement.item.slice('depotstores/'.length) as DepotStore;
	const shape = SOLID[id];
	if (!shape) return [];
	const p = piece.placement;
	const [w, h, d] = itemSize(p.item);
	const c = Math.cos(p.yaw),
		s = Math.sin(p.yaw);
	const q = { x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) };
	return shape(w, h, d).map((b) =>
		box(
			{
				x: p.x + b.center.x * c + b.center.z * s,
				y: p.y + b.center.y,
				z: p.z - b.center.x * s + b.center.z * c
			},
			b.half,
			q
		)
	);
}

/** Whether an item is one of the depots' stores. */
export const isStore = (item: string) => item.startsWith('depotstores/');
