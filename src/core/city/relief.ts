/**
 * Kit relief on the low-rise streets' painted walls (#1051, the city upgrade's
 * slice 4; David's A on #1041). Our walls stay exactly as they are: the glass
 * table (core/city/facade), the breaking glass, the rooms seen through the
 * windows and the enemies' sight through them all read the walls, and none of
 * it moves. These pieces stand on top, cut to the panes the table says are
 * there, never over one:
 *  - a head over each punched window and a sill under it (`relief/head`,
 *    `relief/sill`), modelled here to sit round our panes, not behind them
 *    (the E1 mockup: the Mega Kit's own surrounds are plates behind the glass);
 *  - a ledge under each storey's ribbon of glass (`relief/sill`, stretched);
 *  - a balcony under each pane that comes down near its floor, the panel
 *    blocks' (`relief/balcony`, the Japanese Street apartment's slab and rail),
 *    its rail no higher than the sill: the glass table is not changed;
 *  - a shopfront over each shop bay's glass (`relief/shop-<kind>`, cut from
 *    the Japanese Street pack's shops, tools/assets/kits.ts): awning, fascia,
 *    signs, between the glass's head and the storey over it. Its kind follows
 *    the shop's English sign (#1292, `shopfrontOf`): the Japanese partner's
 *    front where the label has one (layout `SIGN_PARTNERS`), a plain one, the
 *    awning alone (`relief/plain-<kind>`), where not.
 * Each takes its building's wall colour as a trim shade (`trimOf`), per
 * instance (core/city/slots): one item per piece, not one per pane size.
 *
 * Which buildings: no depot, 28 m or lower over their own street, on the
 * shotengai and plain streets (core/city/streets), never downtown. Box and
 * wedge parts take every piece; a chamfered part only its shopfronts; a drum
 * none. Curtain walls and fins are the towers' (slice 5).
 *
 * Variety: each building wears one seeded dress (`DRESSES`) and, if it has
 * shops, one kind of shopfront (one business a building, #1094), and no two
 * neighbours share either (the trick of core/city/roofs' RoofMemory). Its own
 * stream (`seed * k + issue`): no street, lot or pickup moves.
 *
 * Never in front of a story place: a poster, the billboard, a sign (RECORDS,
 * RADIO, the White Dragon), a door onto a footbridge (core/city/acUnits
 * keepOuts), nor under one of the old awnings, which stay; and no shopfront on
 * the cassette shops' buildings (#784: one building tells one thing).
 *
 * Engine-free: render/city/reliefView draws them, within RELIEF.reach of the
 * eye (core/city/budget), faces turned to the eye only; past it the painted
 * facade is all there is, as before.
 */
import { seeded } from '../breach/random';
import { allShops, cassetteSites } from '../cassette/sites';
import { keepOuts, type Extent } from './acUnits';
import type { Placement } from './dressing';
import { windowRects, type GlassRect } from './facade';
import { itemSize, JS_PLAIN_SHOPFRONTS, JS_SHOPFRONTS, type ItemRef } from './kits';
import {
	CITY,
	PALETTE,
	SIDEWALK,
	SIGN_PARTNERS,
	WHITE_DRAGON,
	type CityLayout,
	type Part,
	type SignLabel
} from './layout';
import { levelsOf, tramStairRects } from './levels';
import { characterAt } from './streets';
import { facetsOf, wallTopAt, type Facet } from './stairFrame';
import { hasTallLobby } from './tallLobby';

/** The tuning, one place. Silhouettes guesses, not yet seen by David (Taste.md). */
export const RELIEF = {
	head: 'relief/head' as const satisfies ItemRef,
	sill: 'relief/sill' as const satisfies ItemRef,
	balcony: 'relief/balcony' as const satisfies ItemRef,
	/** Only on buildings this tall or lower over their own street (m): the spec's low rise. */
	maxHeight: 28,
	/** A head runs this far past its pane each side (m), a sill this far. */
	headOver: 0.15,
	sillOver: 0.2,
	/** A ribbon's ledge runs this far past its run of glass each side (m). */
	ledgeOver: 0.15,
	/** Panes of one storey this close (m) are one ribbon: a ribbon's mullions are 0.25. */
	ribbonGap: 0.3,
	/** A balcony under a pane whose sill is this close over its storey's floor (m), or none. */
	nearFloor: 0.9,
	/** A balcony's rail stops this far under its pane's sill (m), and runs this far past it each side. */
	railGap: 0.02,
	balconyOver: 0.2,
	/** Where its slab's top stands over the storey's floor (m), in the item's own height (its rail's foot at 0). */
	slabTop: 0.2,
	/** A shopfront stands this far over its glass (m), and this far under the glass over it. */
	shopGap: 0.02,
	shopClear: 0.05,
	/** A shopfront is drawn this much taller than the pack's (its door 2 m, ours 2.7), at most. */
	shopScale: 4 / 3,
	/** Off the wall (m): a hair, so no piece's back fights the painted wall. */
	off: 0.005,
	/** A shop bay at least this wide (m) takes a shopfront. */
	shopBay: 4.5
} as const;

/** What a building wears: which pieces go round its windows. */
export const DRESSES = ['framed', 'sills', 'hoods', 'bare'] as const;
export type Dress = (typeof DRESSES)[number];

const HEADS: Readonly<Record<Dress, boolean>> = {
	framed: true,
	sills: false,
	hoods: true,
	bare: false
};
const SILLS: Readonly<Record<Dress, boolean>> = {
	framed: true,
	sills: true,
	hoods: false,
	bare: false
};

/** What each piece is: the low rise's, then the towers' (#1052, core/city/towerRelief). */
export type ReliefKind =
	'head' | 'sill' | 'ledge' | 'balcony' | 'shop' | 'fin' | 'band' | 'canopy' | 'crown';

/** One piece on a wall. */
export interface ReliefPiece {
	readonly placement: Placement;
	readonly kind: ReliefKind;
	readonly building: number;
	readonly part: number;
	/** The wall it stands on, its index in `facetsOf(part)`. */
	readonly face: number;
	/** Out of the wall, unit, on plan; and a point on the wall's plane. */
	readonly out: readonly [number, number];
	readonly wall: readonly [number, number];
	/** Its box on the wall: along it from the facet's start, up from the street (world y), out from it. */
	readonly along: readonly [number, number];
	readonly up: readonly [number, number];
	readonly depth: number;
	/** The pane it frames or stands under (world y), for a head, a sill, a balcony and a shopfront. */
	readonly pane?: {
		readonly along: readonly [number, number];
		readonly up: readonly [number, number];
	};
	/** Its trim tint, display RGB. */
	readonly tint: readonly [number, number, number];
}

/** The building's own stream (#1051): the city's seed and the building's, apart from every other draw. */
const reliefSeed = (citySeed: number, id: number): number =>
	((citySeed * 7919 + id * 104729 + 1051) >>> 0) % 2147483647;

type RGB = [number, number, number];
const hex = (h: string): RGB => {
	const n = parseInt(h.slice(1), 16);
	return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const mix = (a: RGB, b: RGB, t: number): RGB => a.map((v, i) => v + (b[i]! - v) * t) as RGB;

/**
 * The trim shade of a wall colour (PALETTE index): a step off the wall, lighter
 * on a mid wall and darker on a pale one, so the frame reads against its wall
 * in both. Colour-lighting guess, not yet seen by David (Taste.md).
 */
export function trimOf(color: number): readonly [number, number, number] {
	const wall = hex(PALETTE[color % PALETTE.length]!);
	const luma = 0.299 * wall[0] + 0.587 * wall[1] + 0.114 * wall[2];
	return luma > 0.8 ? mix(wall, [0.42, 0.42, 0.47], 0.35) : mix(wall, [1, 1, 1], 0.55);
}

/**
 * The procedural pieces (#1051), as built: a box of each, its back left open
 * against the wall, standing on y = 0, its back on z = 0, facing +z, 1 m wide
 * (stretched to its pane). core/city/kits PROCEDURAL_ITEMS says the same.
 * The towers' (#1052, core/city/towerRelief): a fin and a band, 1 m tall and
 * run up or down to their strip of wall (`Placement.tall`); a podium canopy;
 * and a crown, closed all round, for it stands over the roof's edge with no
 * wall behind it and is seen from above.
 */
export const RELIEF_BOXES = {
	'relief/head': { width: 1, height: 0.2, depth: 0.16 },
	'relief/sill': { width: 1, height: 0.12, depth: 0.22 },
	'relief/fin': { width: 1, height: 1, depth: 0.45 },
	'relief/band': { width: 1, height: 1, depth: 0.2 },
	'relief/canopy': { width: 1, height: 0.3, depth: 1.4 },
	'relief/crown': { width: 1, height: 1, depth: 0.4, closed: true }
} as const;

/** A procedural piece's triangles, as `reliefGeometry` builds them: five faces of a box. */
export const RELIEF_BOX_TRIANGLES = 10;

/** A procedural piece's triangles: five faces of a box, six for a closed one. */
export const boxTriangles = (item: keyof typeof RELIEF_BOXES): number =>
	'closed' in RELIEF_BOXES[item] ? RELIEF_BOX_TRIANGLES + 2 : RELIEF_BOX_TRIANGLES;

/** One procedural piece's geometry: positions (Babylon's frame), indices; every corner its own trim. */
export function reliefGeometry(item: keyof typeof RELIEF_BOXES): {
	positions: number[];
	indices: number[];
} {
	const box = RELIEF_BOXES[item];
	const { width, height, depth } = box;
	const x0 = -width / 2,
		x1 = width / 2;
	const positions: number[] = [];
	const indices: number[] = [];
	// Counter-clockwise seen from outside (Babylon: left-handed, front faces clockwise in screen; inkGeometry keeps winding).
	const quad = (a: number[], b: number[], c: number[], d: number[]) => {
		const k = positions.length / 3;
		positions.push(...a, ...b, ...c, ...d);
		indices.push(k, k + 2, k + 1, k, k + 3, k + 2);
	};
	quad([x0, 0, depth], [x1, 0, depth], [x1, height, depth], [x0, height, depth]); // front
	quad([x0, height, depth], [x1, height, depth], [x1, height, 0], [x0, height, 0]); // top
	quad([x0, 0, 0], [x1, 0, 0], [x1, 0, depth], [x0, 0, depth]); // bottom
	quad([x1, 0, depth], [x1, 0, 0], [x1, height, 0], [x1, height, depth]); // +x end
	quad([x0, 0, 0], [x0, 0, depth], [x0, height, depth], [x0, height, 0]); // -x end
	if ('closed' in box) quad([x1, 0, 0], [x0, 0, 0], [x0, height, 0], [x1, height, 0]); // back
	return { positions, indices };
}

/** A building's height over its own street. */
const heightOf = (parts: readonly Part[]) =>
	Math.max(...parts.map((p) => p.y1)) - Math.min(...parts.map((p) => p.y0));

/** Whether a building wears relief at all: low rise, no depot, nowhere downtown. */
export function wearsRelief(layout: CityLayout, building: number): boolean {
	const b = layout.buildings[building]!;
	// A prefab (#1295) wears its model's own.
	if (b.depot || b.prefab) return false;
	if (heightOf(b.parts) > RELIEF.maxHeight) return false;
	// Every wall's street, out across its sidewalk: none downtown.
	const base = b.parts[0]!;
	for (const f of facetsOf(base, () => false)) {
		const mx = (f.a[0] + f.b[0]) / 2 + f.out[0] * (SIDEWALK / 2 + 1);
		const mz = (f.a[1] + f.b[1]) / 2 + f.out[1] * (SIDEWALK / 2 + 1);
		if (characterAt(layout, mx, mz) === 'downtown') return false;
	}
	return true;
}

/** Whether two lots touch (or nearly): neighbours, for the dress memory. */
export const touches = (a: CityLayout['buildings'][number]['lot'], b: typeof a) =>
	a.x0 <= b.x1 + 1 && b.x0 <= a.x1 + 1 && a.z0 <= b.z1 + 1 && b.z0 <= a.z1 + 1;

/** Whether a box meets another (open intervals: touching is clear). */
export const meets = (a: Extent, b: Extent, pad = 0) =>
	a.x0 < b.x1 + pad &&
	a.x1 > b.x0 - pad &&
	a.y0 < b.y1 + pad &&
	a.y1 > b.y0 - pad &&
	a.z0 < b.z1 + pad &&
	a.z1 > b.z0 - pad;

/** A piece's box in the world, from its box on its wall. */
export function pieceExtent(
	f: Pick<Facet, 'a' | 'out'>,
	dir: readonly [number, number],
	along: readonly [number, number],
	up: readonly [number, number],
	depth: number
): Extent {
	const xs: number[] = [],
		zs: number[] = [];
	for (const s of along)
		for (const o of [RELIEF.off, RELIEF.off + depth]) {
			xs.push(f.a[0] + dir[0] * s + f.out[0] * o);
			zs.push(f.a[1] + dir[1] * s + f.out[1] * o);
		}
	return {
		x0: Math.min(...xs),
		x1: Math.max(...xs),
		y0: up[0],
		y1: up[1],
		z0: Math.min(...zs),
		z1: Math.max(...zs)
	};
}

/** What a shopfront, an awning or a ledge may never stand in front of. */
export function reliefKeepOuts(layout: CityLayout): Extent[] {
	const out = keepOuts(layout);
	// The old awnings stay (`build.ts`): a shopfront never under one.
	for (const a of layout.awnings) {
		const c = Math.cos(a.yaw),
			s = Math.sin(a.yaw);
		const hx = Math.abs(c) * (a.width / 2) + Math.abs(s) * a.depth;
		const hz = Math.abs(s) * (a.width / 2) + Math.abs(c) * a.depth;
		out.push({
			x0: a.x - hx,
			x1: a.x + hx,
			y0: a.y - a.drop - 1,
			y1: a.y + 0.5,
			z0: a.z - hz,
			z1: a.z + hz
		});
	}
	// The tram stations' stairs (#932): nothing over them.
	for (const r of tramStairRects(levelsOf(layout).tram, 0.5))
		out.push({ x0: r.x0, x1: r.x1, y0: -Infinity, y1: Infinity, z0: r.z0, z1: r.z1 });
	return out;
}

/** The buildings that never take a shopfront: the cassette shops' (#784) and the White Dragon's. */
export function signedBuildings(layout: CityLayout): Set<number> {
	const out = new Set<number>();
	const sites = cassetteSites(layout);
	if (sites) {
		for (const shop of allShops(sites)) out.add(shop.building);
	}
	for (const s of layout.signs)
		if (s.label === WHITE_DRAGON && s.building !== undefined) out.add(s.building);
	return out;
}

/** What each shop building's English sign says (#1292): one business a building (#1094), so its first sign's label. */
export function shopLabels(layout: CityLayout): Map<number, string> {
	const out = new Map<number, string>();
	for (const s of layout.signs)
		if (!s.roof && s.building !== undefined && !out.has(s.building)) out.set(s.building, s.label);
	return out;
}

/**
 * The shopfront a shop building wears (#1292, the city upgrade's slice 8), by
 * its English sign's `label`: its Japanese partner's (layout `SIGN_PARTNERS`),
 * fascia, lettering and all, beside the English sign; for a label with no
 * partner a plain one, the awning alone, so no shop says two trades. A shop
 * with no sign is half the time a Japanese shop with no English name, half the
 * time plain: about one shopfront in three ends up lettered in Japanese. The
 * old way, any kind on any shop, went with David's verdict (#1385). Never a kind a
 * neighbour (`near`) wears, where another is left; `draw` picks among the rest.
 */
export function shopfrontOf(
	label: string | undefined,
	draw: number,
	near: readonly { shop: ItemRef | null }[]
): ItemRef {
	const lettered = JS_SHOPFRONTS.map((k): ItemRef => `relief/shop-${k}`);
	const plain = JS_PLAIN_SHOPFRONTS.map((k): ItemRef => `relief/plain-${k}`);
	let all: readonly ItemRef[];
	if (label !== undefined) {
		const partner = SIGN_PARTNERS[label as SignLabel];
		if (partner) return `relief/shop-${partner}`;
		all = plain;
	} else {
		// The draw's first half a Japanese shop, its second half plain.
		all = draw < 0.5 ? lettered : plain;
		draw = draw < 0.5 ? draw * 2 : draw * 2 - 1;
	}
	const free = all.filter((i) => !near.some((w) => w.shop === i));
	const from = free.length ? free : all;
	return from[Math.floor(draw * from.length)]!;
}

/** The whole panes of one wall (world y), under its real top (#437: a gable's slant). */
export function panesOf(p: Part, f: Facet, ground: number, lobby: boolean): GlassRect[] {
	const length = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
	const top = f.faceTop - ground;
	const dir: [number, number] = [(f.b[0] - f.a[0]) / length, (f.b[1] - f.a[1]) / length];
	return windowRects(
		p.facade,
		p.shops,
		f.u0,
		f.u0 + length * f.uScale,
		Math.max(0, p.y0 - ground),
		top,
		top,
		lobby,
		f.uEnd
	)
		.map((r) => ({
			u0: (r.u0 - f.u0) / f.uScale,
			u1: (r.u1 - f.u0) / f.uScale,
			y0: ground + r.y0,
			y1: ground + r.y1
		}))
		.filter((r) => {
			if (r.u1 - r.u0 < 0.2 || r.y1 - r.y0 < 0.2) return false;
			const end = (s: number) => wallTopAt(p, f.a[0] + dir[0] * s, f.a[1] + dir[1] * s);
			return r.y1 <= Math.min(end(r.u0), end(r.u1)) + 1e-6;
		});
}

/** Whether a stretch of wall (world y) is clear of every pane of it, but `own`, within 2 cm. */
export function clearOfPanes(
	panes: readonly GlassRect[],
	along: readonly [number, number],
	up: readonly [number, number]
): boolean {
	const e = 0.02;
	return !panes.some(
		(r) => along[0] < r.u1 - e && along[1] > r.u0 + e && up[0] < r.y1 - e && up[1] > r.y0 + e
	);
}

/**
 * Whether a box stands inside any building's part (by more than a hair):
 * every part bucketed on plan, so a piece never stands in another's wall.
 */
export function buildingTest(layout: CityLayout): (box: Extent) => boolean {
	const CELL = 32;
	const grid = new Map<string, Extent[]>();
	const cellKey = (cx: number, cz: number) => `${cx},${cz}`;
	layout.buildings.forEach((b) =>
		b.parts.forEach((q) => {
			const e: Extent = { x0: q.x0, x1: q.x1, y0: q.y0, y1: q.y1, z0: q.z0, z1: q.z1 };
			for (let cx = Math.floor(q.x0 / CELL); cx <= Math.floor(q.x1 / CELL); cx++)
				for (let cz = Math.floor(q.z0 / CELL); cz <= Math.floor(q.z1 / CELL); cz++) {
					const k = cellKey(cx, cz);
					const list = grid.get(k);
					if (list) list.push(e);
					else grid.set(k, [e]);
				}
		})
	);
	return (box: Extent) => {
		for (let cx = Math.floor(box.x0 / CELL); cx <= Math.floor(box.x1 / CELL); cx++)
			for (let cz = Math.floor(box.z0 / CELL); cz <= Math.floor(box.z1 / CELL); cz++)
				for (const e of grid.get(cellKey(cx, cz)) ?? []) if (meets(box, e, -0.01)) return true;
		return false;
	};
}

/**
 * The relief of the whole city: every piece on every wall that wears it.
 * Deterministic for a layout.
 */
export function cityRelief(layout: CityLayout): ReliefPiece[] {
	const steps = reliefSteps(layout);
	for (;;) {
		const r = steps.next();
		if (r.done) return r.value;
	}
}

const shopfronts = new WeakMap<CityLayout, readonly ReliefPiece[]>();

/**
 * The city's shopfronts, in the relief's order (#2425): a torn one is known by
 * its place here, on every side that lays out the same city. Worked out once a
 * layout; `relief` is the whole of it when it has been laid already (the view's,
 * a slice a frame), so the step never pays for it on the page.
 */
export function shopfrontsOf(
	layout: CityLayout,
	relief?: readonly ReliefPiece[]
): readonly ReliefPiece[] {
	let shops = shopfronts.get(layout);
	if (!shops) {
		shops = (relief ?? cityRelief(layout)).filter((p) => p.kind === 'shop');
		shopfronts.set(layout, shops);
	}
	return shops;
}

/**
 * The same, a building at a time (a few dozen milliseconds in all on a
 * desktop, more on a phone): the view takes a slice a frame, so the city
 * never stalls on it. Yields after each building; returns every piece.
 */
export function* reliefSteps(layout: CityLayout): Generator<void, ReliefPiece[]> {
	const avoid = reliefKeepOuts(layout);
	const signed = signedBuildings(layout);
	const labels = shopLabels(layout);
	// The shops whose sign forces their front (#1292): a partnered label's.
	const forced = new Map<number, ItemRef>();
	for (const [id, label] of labels) {
		const partner = SIGN_PARTNERS[label as SignLabel];
		if (partner && !signed.has(id)) forced.set(id, `relief/shop-${partner}`);
	}
	const pieces: ReliefPiece[] = [];
	// What each building already dressed wears: its neighbours wear something else.
	const worn: {
		lot: CityLayout['buildings'][number]['lot'];
		dress: Dress;
		shop: ItemRef | null;
	}[] = [];
	const inABuilding = buildingTest(layout);
	for (let building = 0; building < layout.buildings.length; building++) {
		yield;
		const b = layout.buildings[building]!;
		if (!wearsRelief(layout, building)) continue;
		const rnd = seeded(reliefSeed(layout.seed, building));
		// Its draws first, all of them, so what it skips never shifts another's.
		const dressDraw = rnd();
		const shopDraw = rnd();
		const near = worn.filter((w) => touches(w.lot, b.lot));
		const dresses = DRESSES.filter((d) => !near.some((w) => w.dress === d));
		const dress = (dresses.length ? dresses : DRESSES)[
			Math.floor(dressDraw * (dresses.length || DRESSES.length))
		]!;
		// A neighbour of a partnered trade wears its partner's front whatever comes first (#1292).
		const nearForced = [...forced]
			.filter(([id]) => id !== building && touches(layout.buildings[id]!.lot, b.lot))
			.map(([, shop]) => ({ shop }));
		const shopItem =
			b.parts[0]!.shops && !signed.has(building)
				? shopfrontOf(labels.get(building), shopDraw, [...near, ...nearForced])
				: null;
		worn.push({ lot: b.lot, dress, shop: shopItem });
		const ground = Math.min(...b.parts.map((q) => q.y0));
		// Only what stands near its walls can be in a piece's way.
		const bx0 = Math.min(...b.parts.map((q) => q.x0)) - 4,
			bx1 = Math.max(...b.parts.map((q) => q.x1)) + 4,
			bz0 = Math.min(...b.parts.map((q) => q.z0)) - 4,
			bz1 = Math.max(...b.parts.map((q) => q.z1)) + 4;
		const nearAvoid = avoid.filter((e) => e.x1 > bx0 && e.x0 < bx1 && e.z1 > bz0 && e.z0 < bz1);
		b.parts.forEach((p, part) => {
			if (p.shape === 'cylinder') return;
			const full = p.shape === 'box' || p.shape === 'wedge';
			const lobby = part === 0 && hasTallLobby(b);
			const tint = trimOf(p.color);
			facetsOf(p, () => false).forEach((f, face) => {
				const length = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
				if (length < 2) return;
				const dir: [number, number] = [(f.b[0] - f.a[0]) / length, (f.b[1] - f.a[1]) / length];
				const yaw = Math.atan2(f.out[0], f.out[1]);
				const panes = panesOf(p, f, ground, lobby);
				const add = (
					kind: ReliefKind,
					item: ItemRef,
					along: readonly [number, number],
					up: readonly [number, number],
					depth: number,
					scale: number,
					stretch: number,
					pane?: GlassRect,
					/** A kit item stands centred on its origin in depth; a procedural one on its back. */
					centred = false
				) => {
					if (along[0] < -1e-6 || along[1] > length + 1e-6) return;
					// Under the wall's real top (a gable's slant) at both its ends.
					const end = (s: number) => wallTopAt(p, f.a[0] + dir[0] * s, f.a[1] + dir[1] * s);
					if (up[1] > Math.min(end(along[0]), end(along[1])) + 1e-6) return;
					if (up[0] < p.y0 - 1e-6) return;
					if (!clearOfPanes(panes, along, up)) return;
					const box = pieceExtent(f, dir, along, up, depth);
					if (nearAvoid.some((e) => meets(box, e))) return;
					if (inABuilding(box)) return;
					const mid = (along[0] + along[1]) / 2;
					const off = RELIEF.off + (centred ? depth / 2 : 0);
					pieces.push({
						placement: {
							item,
							x: f.a[0] + dir[0] * mid + f.out[0] * off,
							y: up[0],
							z: f.a[1] + dir[1] * mid + f.out[1] * off,
							yaw,
							scale,
							...(stretch !== 1 ? { stretch } : {}),
							prop: -1
						},
						kind,
						building,
						part,
						face,
						out: f.out,
						wall: f.a,
						along,
						up,
						depth,
						...(pane ? { pane: { along: [pane.u0, pane.u1], up: [pane.y0, pane.y1] } } : {}),
						tint
					});
				};
				// The shop storey: a shopfront over each bay's glass.
				if (shopItem && p.shops && p.y0 <= ground + 1e-6) {
					const item = shopItem;
					const [w, h, d] = itemSize(item);
					for (const r of panes) {
						if (r.y1 > ground + SHOP_GLASS_TOP + 1e-6 || r.u1 - r.u0 < RELIEF.shopBay) continue;
						const y0 = r.y1 + RELIEF.shopGap;
						// Under the glass over it, or the wall's top.
						const over = panes.filter((o) => o.y0 > r.y1 + 1e-6 && o.u0 < r.u1 && o.u1 > r.u0);
						const ceiling = Math.min(f.faceTop, ...over.map((o) => o.y0)) - RELIEF.shopClear;
						const scale = Math.min(RELIEF.shopScale, (ceiling - y0) / h);
						if (scale < 0.75) continue;
						const mid = (r.u0 + r.u1) / 2;
						// The pack's width as it is (its 6 m bay is ours): scale up, stretched back.
						add(
							'shop',
							item,
							[mid - w / 2, mid + w / 2],
							[y0, y0 + h * scale],
							d * scale,
							scale,
							1 / scale,
							r,
							true
						);
					}
				}
				if (!full) return;
				const rows = new Map<number, GlassRect[]>();
				for (const r of panes) {
					// The shop storey's glass and a tall lobby's are their own.
					if (p.shops && r.y1 <= ground + SHOP_GLASS_TOP + 1e-6 && p.y0 <= ground + 1e-6) continue;
					if (lobby && r.y0 < ground + LOBBY_TOP - 1e-6) continue;
					const key = Math.round(r.y0 * 100);
					const row = rows.get(key);
					if (row) row.push(r);
					else rows.set(key, [r]);
				}
				for (const row of rows.values()) {
					row.sort((a, c) => a.u0 - c.u0);
					if (p.facade === 'ribbon' || p.facade === 'banded') {
						// A ledge under each run of glass.
						if (!SILLS[dress] && !HEADS[dress]) continue;
						let run: GlassRect[] = [];
						const flush = () => {
							if (!run.length) return;
							const a = run[0]!.u0 - RELIEF.ledgeOver,
								c = run[run.length - 1]!.u1 + RELIEF.ledgeOver;
							const { height, depth } = RELIEF_BOXES[RELIEF.sill];
							const y = run[0]!.y0;
							const lo = Math.max(0, a),
								hi = Math.min(length, c);
							add('ledge', RELIEF.sill, [lo, hi], [y - height, y], depth, 1, hi - lo);
							run = [];
						};
						for (const r of row) {
							if (run.length && r.u0 - run[run.length - 1]!.u1 > RELIEF.ribbonGap) flush();
							run.push(r);
						}
						flush();
						continue;
					}
					if (p.facade !== 'grid' && p.facade !== 'panel') continue;
					for (const r of row) {
						const floor = ground + Math.floor((r.y0 - ground + 1e-6) / CITY.floor) * CITY.floor;
						const low = r.y0 - floor <= RELIEF.nearFloor;
						if (HEADS[dress]) {
							const { height, depth } = RELIEF_BOXES[RELIEF.head];
							const lo = Math.max(0, r.u0 - RELIEF.headOver),
								hi = Math.min(length, r.u1 + RELIEF.headOver);
							add('head', RELIEF.head, [lo, hi], [r.y1, r.y1 + height], depth, 1, hi - lo, r);
						}
						if (low && dress !== 'bare') {
							// A balcony: its slab's top on the floor, its rail up to just under the sill.
							const [bw, bh, bd] = itemSize(RELIEF.balcony);
							const scale = (r.y0 - RELIEF.railGap - floor) / (bh - RELIEF.slabTop);
							const foot = floor - RELIEF.slabTop * scale;
							const lo = Math.max(0, r.u0 - RELIEF.balconyOver),
								hi = Math.min(length, r.u1 + RELIEF.balconyOver);
							add(
								'balcony',
								RELIEF.balcony,
								[lo, hi],
								[foot, foot + bh * scale],
								bd * scale,
								scale,
								(hi - lo) / (bw * scale),
								r,
								true
							);
						} else if (SILLS[dress]) {
							const { height, depth } = RELIEF_BOXES[RELIEF.sill];
							const lo = Math.max(0, r.u0 - RELIEF.sillOver),
								hi = Math.min(length, r.u1 + RELIEF.sillOver);
							add('sill', RELIEF.sill, [lo, hi], [r.y0 - height, r.y0], depth, 1, hi - lo, r);
						}
					}
				}
			});
		});
	}
	return pieces;
}

/** The shop storey's glass tops out here over the street (facade.ts SHOP up band: 0.3 to 3.3). */
export const SHOP_GLASS_TOP = 3.3;
/** A tall lobby's panes reach this high (facade.ts LOBBY_TOP). */
export const LOBBY_TOP = 8;

/**
 * Whether the eye stands in front of a piece's wall, or less than `slack` m
 * behind its plane (the view gathers every GATHER_SLACK of travel): a wall
 * turned away from the eye uploads nothing.
 */
export function facesEye(
	piece: Pick<ReliefPiece, 'out' | 'wall'>,
	eye: { readonly x: number; readonly z: number },
	slack: number
): boolean {
	return (eye.x - piece.wall[0]) * piece.out[0] + (eye.z - piece.wall[1]) * piece.out[1] > -slack;
}
