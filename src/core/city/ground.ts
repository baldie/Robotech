/**
 * The city's raised ground (#483): the paving of every block (its sidewalks)
 * up at the kerb, the parks' lawns and the diagonal avenue's planted median, as
 * render/city/build draws them over the road; and the boulevard's grass median,
 * which lies level with the road (#2840). The collision proxies have only
 * the road under them, so anything that must lie on the ground a player sees
 * (a bullet hole) needs these too, and the pilot on foot stands on them
 * (`footGround`, #592). Engine-free; build.ts lays its ground from this list,
 * so the two cannot drift.
 */
import { box, type Box } from '../collision/proxy';
import type { CityLayout, Rect } from './layout';
import { streetPlate } from './tunnel';
import { groundAt, levelsOf } from './levels';
import { band, clipPoly, segments, type XZ } from './ways';
import { hullPaving } from './hull';
import { bunkerPavingHoles, bunkerPits, minusRects } from './bunker';
import { landTop } from '../earth/land';
import { localeOf } from '../world/locale';
import { near, topOver } from '../world/placement';
import { roadSurface, type RoadSurface } from './roadMarks';
import { MEDIAN_PIECE, medianSpans, onMedian } from './median';
import { parkPlan } from './parkPlan';

/** The top of a block's paving: a kerb's height over the road. */
export const KERB = 0.25;
/** How far a park's lawn stands over its ground. */
export const LAWN = 0.35;
/** The boulevard's grass median, from the road: level with it, so a car drives across (#2840). */
export const MEDIAN_TOP = 0;
/** The diagonal avenue's median (#664), from the road: a raised planter. */
export const AVENUE_MEDIAN_TOP = 0.6;
/**
 * The avenue median's hidden step for the pilot on foot (#592): the planter stands
 * AVENUE_MEDIAN_TOP straight up from the road, over the pilot's step-up (0.45 m), so
 * its rim this wide (m) is a step this high, inside the planter, and the pilot
 * steps up onto it the way it steps up a kerb. Wider than the pilot's radius
 * (0.3 m), so its middle comes over the step before the planter's top stops it.
 */
export const MEDIAN_STEP = { width: 0.4, top: 0.3 } as const;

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
	/**
	 * Its footprint when it is no rectangle (#664): a convex polygon, the
	 * paving a way's road cut, or a way's median turned to its heading. The
	 * x/z bounds are then the polygon's box.
	 */
	readonly poly?: readonly XZ[];
	/**
	 * Paving only: the whole block it is a piece of (or the esplanade's third),
	 * before anything was cut out of it. What is one answer a block is asked of
	 * this, not of the piece (#3781, core/city/roadMarks shotengaiPaving).
	 */
	readonly block?: Rect;
	/** A turned rectangle's own frame (a way's median): its middle, half sizes, and yaw (local z along). */
	readonly turned?: {
		readonly x: number;
		readonly z: number;
		readonly hx: number;
		readonly hz: number;
		readonly yaw: number;
	};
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
 * the median in pieces, and the esplanade by the window wall in three, in a
 * place that has one (core/world/locale).
 */
export function groundSlabs(layout: CityLayout): GroundSlab[] {
	const out: GroundSlab[] = [];
	const supers = layout.superblocks ?? [];
	const ways = layout.ways ?? [];
	const along = layout.streets.filter((s) => s.axis === 'x').sort((a, b) => a.at - b.at);
	const across = layout.streets.filter((s) => s.axis === 'z').sort((a, b) => a.at - b.at);
	// A small town's blocks (#2912) are yards: grass from kerb to kerb.
	const paved = !localeOf(layout).smallTown;
	for (let i = 0; paved && i + 1 < across.length; i++) {
		for (let k = 0; k + 1 < along.length; k++) {
			const x0 = across[i]!.at + across[i]!.width / 2;
			const x1 = across[i + 1]!.at - across[i + 1]!.width / 2;
			const z0 = along[k]!.at + along[k]!.width / 2;
			const z1 = along[k + 1]!.at - along[k + 1]!.width / 2;
			// A raised block is its terrace or deck (core/city/levels).
			if (groundAt(layout, (x0 + x1) / 2, (z0 + z1) / 2) > 0 && raisedBlock(layout, x0, z0))
				continue;
			// A superblock's blocks are its one slab (below).
			if (
				supers.some(
					(m) => x0 >= m.x0 - 0.01 && x1 <= m.x1 + 0.01 && z0 >= m.z0 - 0.01 && z1 <= m.z1 + 0.01
				)
			)
				continue;
			out.push(...paving(layout, { x0, x1, z0, z1 }));
		}
	}
	for (const m of supers) out.push(...paving(layout, m));
	for (const o of layout.open) {
		// Laid out (#2274): a park's lawn in pieces between its paths, a plaza's green round its court.
		const plan = parkPlan(o, o.kind);
		if (o.kind !== 'park' && !plan?.lawns.length) continue;
		// On a terrace or a deck: the lawn on its top.
		const y = groundAt(layout, (o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2) || KERB;
		if (!plan) {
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
			continue;
		}
		for (const poly of plan.lawns) {
			const b = bounds(poly);
			const rect = poly.length === 4 && sameRect(poly, b);
			out.push({
				kind: 'park',
				...b,
				y0: y,
				y1: y + LAWN,
				at: [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2],
				...(rect ? {} : { poly })
			});
		}
	}
	for (const s of layout.streets.filter((m) => m.median > 0))
		for (const [a, b] of medianSpans(layout, s))
			out.push({
				kind: 'median',
				x0: a,
				x1: b,
				y0: 0,
				y1: MEDIAN_TOP,
				z0: s.at - s.median / 2,
				z1: s.at + s.median / 2,
				at: [(a + b) / 2, s.at]
			});
	// A way's median (#664): planted down its runs, turned to its heading, piece by piece.
	for (const w of ways) {
		if (w.median <= 0) continue;
		for (const [a, b] of w.medianRuns)
			for (const seg of segments(w)) {
				const t0 = Math.max(a, seg.start) - seg.start,
					t1 = Math.min(b, seg.start + seg.length) - seg.start;
				for (let t = t0; t1 - t > 4; t += MEDIAN_PIECE) {
					const e = Math.min(t1, t + MEDIAN_PIECE);
					const poly = band(seg, w.median / 2, t, e);
					const mid = (t + e) / 2;
					const x = seg.ax + seg.ux * mid,
						z = seg.az + seg.uz * mid;
					out.push({
						...bounds(poly),
						kind: 'median',
						y0: 0,
						y1: AVENUE_MEDIAN_TOP,
						at: [x, z],
						poly,
						turned: { x, z, hx: w.median / 2, hz: (e - t) / 2, yaw: seg.yaw }
					});
				}
			}
	}
	// The esplanade by the window wall, from the last cross street's kerb: only where the place has one.
	const { ground, esplanade } = localeOf(layout);
	const { x1, z0, z1 } = ground;
	const end = across.at(-1);
	const from = end ? end.at + end.width / 2 : x1 - esplanade;
	for (let k = 0; k < (esplanade > 0 ? 3 : 0); k++) {
		const za = z0 + ((z1 - z0) * k) / 3,
			zb = z0 + ((z1 - z0) * (k + 1)) / 3;
		for (const g of paving(layout, { x0: from, x1, z0: za, z1: zb }))
			out.push({ ...g, at: [Math.max(from + 1, g.x0 + 1), (g.z0 + g.z1) / 2] });
	}
	// The depots' bunkers (#1074): the paving open over each stair's well, inside its blockhouse,
	// stood back from the well's lip so the lip is the one face at its edge (#1306). And over the
	// U.N. Spacy hangar's lift (#1479): its door's leaves close it, its deck fills it.
	const pits = [...bunkerPavingHoles(layout), ...spacyOpening(layout)];
	return pits.length ? out.flatMap((g) => (g.kind === 'paving' ? openPaving(g, pits) : [g])) : out;
}

/**
 * The raised ground as render/city/build draws it: `groundSlabs`, but open
 * under each pre-built building's own ground floor (#1500, PrefabPlace.floor),
 * whose top is the paving's, so the two never share a plane (#1515). What the
 * pilot stands on and what lies on the ground (`footGround`, the bullet holes)
 * keep the paving whole: its top there is the floor's.
 */
export function drawnGroundSlabs(layout: CityLayout): GroundSlab[] {
	const slabs = groundSlabs(layout);
	const floors = prefabFloors(layout);
	return floors.length
		? slabs.flatMap((g) => (g.kind === 'paving' ? openPaving(g, floors) : [g]))
		: slabs;
}

/** Where each pre-built building's model draws its own floor at the paving's top (#1500). */
export function prefabFloors(layout: CityLayout): Rect[] {
	return layout.buildings.flatMap((b) => (b.prefab?.floor ? [b.prefab.floor] : []));
}

/** The U.N. Spacy hangar's shaft on plan (#1258, #1479), where the street is open: none without it. */
export function spacyOpening(layout: CityLayout): Rect[] {
	return (layout.spacyHangars ?? []).map((h) => h.pad);
}

/**
 * The street plate in pieces (render/city/build draws it): open over the
 * tunnel's mouths (#671), the depots' bunkers' stair wells (#1074) and the
 * U.N. Spacy hangar's shaft (#1479), so what is under each shows. It covers the
 * place's own ground (#2808); only the SDF-1's hold has a tunnel under it.
 */
export function streetPlateOf(layout: CityLayout): Rect[] {
	const open = [...bunkerPits(layout), ...spacyOpening(layout)];
	if (layout.tunnel) return streetPlate(layout.tunnel, open);
	const { ground } = localeOf(layout);
	return open.length ? minusRects([ground], open) : [ground];
}

/**
 * The street plate as render/city/build draws it: `streetPlateOf`, but open
 * under the boulevard's median too (#2840). Its grass lies in the road's own
 * plane, so the road under it is not drawn and the two never fight.
 */
export function drawnStreetPlate(layout: CityLayout): Rect[] {
	return minusRects(streetPlateOf(layout), groundSlabs(layout).filter(isFlat));
}

/** Whether a slab lies level with what is under it (the boulevard's median, #2840): grass, but nothing raised. */
export const isFlat = (g: GroundSlab): boolean => g.y1 <= g.y0;

/** Inside `r`, on plan? */
const overlaps = (g: GroundSlab, r: Rect) =>
	g.x0 < r.x1 && g.x1 > r.x0 && g.z0 < r.z1 && g.z1 > r.z0;

/** The polygon's part on one side of a line: inside where `side(p)` is >= 0 (Sutherland-Hodgman). */
function clipSide(poly: readonly XZ[], side: (p: XZ) => number): XZ[] {
	const out: XZ[] = [];
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i]!,
			b = poly[(i + 1) % poly.length]!;
		const sa = side(a),
			sb = side(b);
		if (sa >= 0) out.push(a);
		if (sa >= 0 !== sb >= 0) {
			const t = sa / (sa - sb);
			out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
		}
	}
	return out;
}

/** A convex polygon less a rect: its parts west and east of it, then south and north of it between. */
function polyLess(poly: readonly XZ[], r: Rect): XZ[][] {
	const between = clipSide(
		clipSide(poly, (p) => p[0] - r.x0),
		(p) => r.x1 - p[0]
	);
	return [
		clipSide(poly, (p) => r.x0 - p[0]),
		clipSide(poly, (p) => p[0] - r.x1),
		clipSide(between, (p) => r.z0 - p[1]),
		clipSide(between, (p) => p[1] - r.z1)
	].filter((p) => p.length >= 3 && Math.abs(area(p)) > 1e-4);
}

const area = (p: readonly XZ[]) =>
	p.reduce((s, a, i) => {
		const b = p[(i + 1) % p.length]!;
		return s + a[0] * b[1] - b[0] * a[1];
	}, 0) / 2;

/** A paving slab with the bunkers' wells taken out of it: itself where none is under it. */
function openPaving(g: GroundSlab, pits: readonly Rect[]): GroundSlab[] {
	const hit = pits.filter((r) => overlaps(g, r));
	if (!hit.length) return [g];
	const square: XZ[] = [
		[g.x0, g.z0],
		[g.x0, g.z1],
		[g.x1, g.z1],
		[g.x1, g.z0]
	];
	let polys: XZ[][] = [g.poly ? [...g.poly] : square];
	for (const r of hit) polys = polys.flatMap((p) => polyLess(p, r));
	return polys.map((poly) => {
		const b = bounds(poly);
		const rect = poly.length === 4 && sameRect(poly, b);
		const at: [number, number] = [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2];
		const { kind, y0, y1, block } = g;
		return {
			kind,
			...b,
			y0,
			y1,
			at,
			...(rect ? {} : { poly }),
			...(block ? { block } : {})
		};
	});
}

/** A polygon's bounds, as a slab's. */
function bounds(poly: readonly XZ[]): { x0: number; x1: number; z0: number; z1: number } {
	const xs = poly.map((p) => p[0]),
		zs = poly.map((p) => p[1]);
	return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
}

/**
 * The paving of one block (or the esplanade's third): the rectangle, or where
 * a way's road crosses it (#664), what is left either side, cut on its kerbs.
 * By the hull (#672), what stands clear of it and its bent road, cut on that
 * road's kerb (core/city/hull hullPaving): the hull's ways are cut there, not
 * here.
 */
function paving(layout: CityLayout, r: Rect): GroundSlab[] {
	const ways = (layout.ways ?? []).filter((w) => w.kind !== 'hull');
	const bent = layout.hull ? hullPaving(layout.hull, r) : null;
	const block: Rect = { x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1 };
	const square: XZ[] = [
		[r.x0, r.z0],
		[r.x0, r.z1],
		[r.x1, r.z1],
		[r.x1, r.z0]
	];
	const pieces =
		ways.length || bent
			? (bent ?? [square]).flatMap((p) =>
					ways.length ? clipPoly(p, ways, (w) => w.width / 2, 2) : [p]
				)
			: null;
	if (!pieces || (pieces.length === 1 && pieces[0]!.length === 4 && sameRect(pieces[0]!, r)))
		return [
			{
				kind: 'paving',
				x0: r.x0,
				x1: r.x1,
				z0: r.z0,
				z1: r.z1,
				y0: 0,
				y1: KERB,
				at: [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2],
				block
			}
		];
	return pieces.map((poly) => {
		const b = bounds(poly);
		const cx = poly.reduce((a, p) => a + p[0], 0) / poly.length,
			cz = poly.reduce((a, p) => a + p[1], 0) / poly.length;
		return { kind: 'paving' as const, ...b, y0: 0, y1: KERB, at: [cx, cz] as const, poly, block };
	});
}

const sameRect = (poly: readonly XZ[], r: Rect) =>
	poly.every(
		([x, z]) =>
			(Math.abs(x - r.x0) < 1e-6 || Math.abs(x - r.x1) < 1e-6) &&
			(Math.abs(z - r.z0) < 1e-6 || Math.abs(z - r.z1) < 1e-6)
	);

/** How wide (m) the strips are that stand in for a cut slab under foot: a kerb's sliver is at most this much off. */
const STRIP = 2;

/**
 * Boxes standing in for a slab (#664): itself when it is a rectangle, its own
 * turned box when it is a way's median, and when it is a cut polygon strips
 * along x, each as deep as the polygon is all across it, so none pokes out
 * over the road; the kerb is at most a strip's slant off. None for a slab level
 * with the road (`isFlat`): the road is what is met there.
 */
export function slabBoxes(g: GroundSlab, y0 = g.y0, y1 = g.y1, shrink = 0): Box[] {
	if (isFlat(g)) return [];
	if (g.turned) {
		const t = g.turned;
		return [
			box(
				{ x: t.x, y: (y0 + y1) / 2, z: t.z },
				{ x: t.hx - shrink, y: (y1 - y0) / 2, z: t.hz - shrink },
				{ x: 0, y: Math.sin(t.yaw / 2), z: 0, w: Math.cos(t.yaw / 2) }
			)
		];
	}
	if (!g.poly) return [span(g.x0 + shrink, g.x1 - shrink, y0, y1, g.z0 + shrink, g.z1 - shrink)];
	const strips: [number, number, number, number][] = [];
	const n = Math.max(1, Math.ceil((g.x1 - g.x0) / STRIP));
	const step = (g.x1 - g.x0) / n;
	for (let k = 0; k < n; k++) {
		const xa = g.x0 + k * step,
			xb = xa + step;
		// The polygon's z extent across the strip: the narrower of its two edges' (convex).
		const a = zRange(g.poly, xa + 1e-6),
			b = zRange(g.poly, xb - 1e-6);
		if (!a || !b) continue;
		const za = Math.max(a[0], b[0]) + shrink,
			zb = Math.min(a[1], b[1]) - shrink;
		if (zb - za <= 0.2) continue;
		// Where the polygon is square across, one box for the run of strips.
		const last = strips.at(-1);
		if (
			last &&
			Math.abs(last[1] - xa) < 1e-6 &&
			Math.abs(last[2] - za) < 1e-6 &&
			Math.abs(last[3] - zb) < 1e-6
		)
			last[1] = xb;
		else strips.push([xa, xb, za, zb]);
	}
	return strips.map(([xa, xb, za, zb]) => span(xa, xb, y0, y1, za, zb));
}

/** Where a convex polygon spans along z at x, or null. */
function zRange(poly: readonly XZ[], x: number): [number, number] | null {
	let lo = Infinity,
		hi = -Infinity;
	for (let i = 0; i < poly.length; i++) {
		const p = poly[i]!,
			q = poly[(i + 1) % poly.length]!;
		if ((p[0] - x) * (q[0] - x) > 0) continue;
		const z =
			Math.abs(q[0] - p[0]) < 1e-9
				? [p[1], q[1]]
				: [p[1] + ((x - p[0]) / (q[0] - p[0])) * (q[1] - p[1])];
		for (const v of z) {
			lo = Math.min(lo, v);
			hi = Math.max(hi, v);
		}
	}
	return lo <= hi ? [lo, hi] : null;
}

const span = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box =>
	box(
		{ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 },
		{ x: (x1 - x0) / 2, y: (y1 - y0) / 2, z: (z1 - z0) / 2 }
	);

/**
 * What the pilot on foot stands on of the raised ground (#592): every slab as
 * a box, so the feet are on the sidewalk, the lawn and the avenue median's
 * grass, not on the road under them. The boulevard's median is level with the
 * road (#2840) and adds none. The avenue's is two: the planter at its rim, MEDIAN_STEP
 * high, and its middle at AVENUE_MEDIAN_TOP, so it is stepped onto, never a wall.
 * Only the pilot's: the machines' collision (core/city/biome cityProxies) is
 * unchanged.
 */
export function footGround(layout: CityLayout): Box[] {
	const out: Box[] = [];
	for (const g of groundSlabs(layout)) {
		if (g.kind !== 'median') {
			out.push(...slabBoxes(g));
			continue;
		}
		const w = MEDIAN_STEP.width;
		out.push(...slabBoxes(g, g.y0, g.y0 + MEDIAN_STEP.top));
		out.push(...slabBoxes(g, g.y0, g.y1, w));
	}
	return out;
}

const footGrounds = new WeakMap<CityLayout, Box[]>();

/**
 * The top of what a thing set down at (x, z) stands on (#971 S6): the paving,
 * a lawn or the median over the ground there (groundAt), else that ground.
 * The layout stands its props on the road's level; drawn there, each stood a
 * kerb deep in the paving.
 */
export function groundTop(layout: CityLayout, x: number, z: number): number {
	const base = groundAt(layout, x, z);
	let boxes = footGrounds.get(layout);
	if (!boxes) footGrounds.set(layout, (boxes = footGround(layout)));
	// An open place's dunes and rubble (#2891): none in the city.
	let top = Math.max(base, landTop(layout, x, z));
	for (const g of near(boxes, x, z)) {
		const t = topOver(g, x, z);
		if (t !== null && t > top && t - base <= AVENUE_MEDIAN_TOP + 1e-6) top = t;
	}
	return top;
}

/**
 * Whether a car left at (x, z) would stand off the road (#971 S6): up on a
 * kerb, a lawn or the avenue's median, or on the boulevard's grass, which is
 * level with the road (#2840) but still no place to park.
 */
export function offRoad(layout: CityLayout, x: number, z: number): boolean {
	return groundTop(layout, x, z) > groundAt(layout, x, z) + 1e-6 || onMedian(layout, x, z);
}

/** The road's own surfaces (#1046, core/city/roadMarks): its marks. They add no ground. */
export function roadSurfaceOf(layout: CityLayout): RoadSurface {
	return roadSurface(layout, groundSlabs(layout));
}
