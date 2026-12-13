import { box, type Box } from '../collision/proxy';
import type { CityLayout } from '../city/layout';
import {
	levelsOf,
	PLATFORM_EDGE,
	stairOf,
	type Overpass,
	type Ramp,
	type Side,
	type Station,
	type Terrace,
	type Tram
} from '../city/levels';
import { LAYER } from './layers';
import type { WorldBox } from './world';

/**
 * The guard rails out in the city that the pilot walks against (#1089): the
 * terraces' and decks' balustrades, the road bridges' rails, each road
 * ramp's outer balustrade and the tram stairs' rails (#932). render/city/build
 * draws them from these very shapes; `barrierBoxes` gives the pilot each as a
 * wall it meets with its body (FOOTWAY, the pilot's view only, as the
 * footbridges' rails are since #996).
 *
 * Before #1089 none of these was a box: only the foot's edge test (onfoot/
 * pilot moveBody), which asks whether the pilot's *centre* is over a drop,
 * kept the pilot on the walk, so half its body stood out past the rail.
 *
 * Machines are not given them: a 1.1 m rail is under every walker's step
 * (contact STEP_UP), and fire and sight never read FOOTWAY, so neither
 * bullets nor rays meet them any differently.
 */

/** A balustrade's height over what it stands on and its thickness (render/city/build draws them). */
export const BALUSTRADE = { height: 1.1, thick: 0.3 } as const;

/** An upright box by its extent. */
export interface Extent {
	readonly x0: number;
	readonly x1: number;
	readonly y0: number;
	readonly y1: number;
	readonly z0: number;
	readonly z1: number;
}

/**
 * A rail drawn as a thin panel (#932, the road ramps): its line on plan from
 * `a` to `b`, its foot at `ya` over a and `yb` over b, `height` tall.
 */
export interface RailLine {
	readonly a: { readonly x: number; readonly z: number };
	readonly b: { readonly x: number; readonly z: number };
	readonly ya: number;
	readonly yb: number;
}

const opposite = (s: Side): Side =>
	s === 'x0' ? 'x1' : s === 'x1' ? 'x0' : s === 'z0' ? 'z1' : 'z0';

/**
 * A terrace's or a deck's balustrade (#297): along each edge, BALUSTRADE.thick
 * in from it, open where a ramp, stairs or a road bridge meet it. The rails
 * along z stop short of the corners, which the rails along x fill (#486).
 */
export function terraceRails(
	t: Terrace,
	ramps: readonly Ramp[],
	overpasses: readonly Overpass[]
): Extent[] {
	const out: Extent[] = [];
	const y0 = t.y,
		y1 = t.y + BALUSTRADE.height,
		w = BALUSTRADE.thick;
	for (const s of ['x0', 'x1', 'z0', 'z1'] as const) {
		const alongX = s[0] === 'z';
		const edge = t[s];
		const lo = alongX ? t.x0 : t.z0;
		const hi = alongX ? t.x1 : t.z1;
		const gaps: [number, number][] = [];
		for (const r of ramps) {
			if (r.wall !== opposite(s) || Math.abs(r[opposite(s)] - edge) > 0.01) continue;
			const a = alongX ? r.x0 : r.z0;
			const b = alongX ? r.x1 : r.z1;
			const open = (b - a) * 0.4;
			gaps.push(r.high[1] === '1' ? [b - open, b + 0.5] : [a - 0.5, a + open]);
		}
		for (const o of overpasses) {
			if (Math.abs(o[opposite(s)] - edge) > 0.01) continue;
			gaps.push(alongX ? [o.x0, o.x1] : [o.z0, o.z1]);
		}
		gaps.sort((p, q) => p[0] - q[0]);
		let at = lo;
		const run = (from: number, to: number) => {
			const a = alongX ? from : Math.max(from, t.z0 + w);
			const b = alongX ? to : Math.min(to, t.z1 - w);
			if (b - a < 0.5) return;
			const inward = s[1] === '0' ? 1 : -1;
			const c0 = Math.min(edge, edge + inward * w),
				c1 = Math.max(edge, edge + inward * w);
			out.push(
				alongX ? { x0: a, x1: b, y0, y1, z0: c0, z1: c1 } : { x0: c0, x1: c1, y0, y1, z0: a, z1: b }
			);
		};
		for (const [a, b] of gaps) {
			if (a > at) run(at, Math.min(a, hi));
			at = Math.max(at, b);
		}
		if (at < hi) run(at, hi);
	}
	return out;
}

/** A road bridge's balustrade down each side (#297). */
export function overpassRails(o: Overpass): Extent[] {
	const y0 = o.y,
		y1 = o.y + BALUSTRADE.height,
		w = BALUSTRADE.thick;
	return o.axis === 'x'
		? [
				{ x0: o.x0, x1: o.x1, y0, y1, z0: o.z0, z1: o.z0 + w },
				{ x0: o.x0, x1: o.x1, y0, y1, z0: o.z1 - w, z1: o.z1 }
			]
		: [
				{ x0: o.x0, x1: o.x0 + w, y0, y1, z0: o.z0, z1: o.z1 },
				{ x0: o.x1 - w, x1: o.x1, y0, y1, z0: o.z0, z1: o.z1 }
			];
}

/** How far in from a road ramp's outer side its balustrade's inner face is drawn. */
export const RAMP_RAIL_THICK = 0.05;

/**
 * A road ramp's balustrade (#297): along its outer side, sloped with the
 * road from its low end to its high. Stairs have none: they stand against
 * the terrace's wall and step down to the street on their open side.
 */
export function rampRail(r: Ramp): RailLine | null {
	if (r.kind !== 'road') return null;
	const alongX = r.high[0] === 'x';
	const up = r.high[1] === '1';
	const c =
		r.wall[1] === '0'
			? r[opposite(r.wall)] - RAMP_RAIL_THICK / 2
			: r[opposite(r.wall)] + RAMP_RAIL_THICK / 2;
	const lo = alongX ? (up ? r.x0 : r.x1) : up ? r.z0 : r.z1;
	const hi = alongX ? (up ? r.x1 : r.x0) : up ? r.z1 : r.z0;
	return alongX
		? { a: { x: lo, z: c }, b: { x: hi, z: c }, ya: r.y0, yb: r.y1 }
		: { a: { x: c, z: lo }, b: { x: c, z: hi }, ya: r.y0, yb: r.y1 };
}

/** How far a tram stair's rail stands in from the edge it guards (#932). */
export const TRAM_RAIL_OFF = 0.02;

/**
 * A tram station's stair rails (#932): a panel along every open edge, sloped
 * with each flight. The first flight's two sides, the second's two, the mid
 * landing's three open sides and the top landing's outer edge.
 */
export function tramStairRails(t: Tram, s: Station): RailLine[] {
	const parts = stairOf(t, s);
	const { side: sd, dir } = s.stair;
	const zAt = (off: number) => t.z + sd * off;
	const inner = -PLATFORM_EDGE,
		outer = PLATFORM_EDGE,
		mid = (inner + outer) / 2;
	const n = parts.steps.length / 2;
	const first = parts.steps.slice(0, n),
		second = parts.steps.slice(n);
	const [midLanding, topLanding] = parts.landings as [
		(typeof parts.landings)[number],
		(typeof parts.landings)[number]
	];
	const near = (p: { x0: number; x1: number }) => (dir > 0 ? p.x0 : p.x1);
	const far = (p: { x0: number; x1: number }) => (dir > 0 ? p.x1 : p.x0);
	const along = (xa: number, ya: number, xb: number, yb: number, z: number): RailLine => ({
		a: { x: xa, z },
		b: { x: xb, z },
		ya,
		yb
	});
	const out: RailLine[] = [];
	const f0 = first[0]!,
		f1 = first.at(-1)!;
	for (const off of [inner + TRAM_RAIL_OFF, mid - TRAM_RAIL_OFF])
		out.push(along(near(f0), 0, far(f1), f1.y, zAt(off)));
	const s0 = second[0]!,
		s1 = second.at(-1)!;
	for (const off of [mid + TRAM_RAIL_OFF, outer - TRAM_RAIL_OFF])
		out.push(along(far(s0), midLanding.y, near(s1), s1.y, zAt(off)));
	const y = midLanding.y;
	out.push(along(near(midLanding), y, far(midLanding), y, zAt(outer - TRAM_RAIL_OFF)));
	out.push(along(near(midLanding), y, far(midLanding), y, zAt(inner + TRAM_RAIL_OFF)));
	const xe = far(midLanding) - dir * TRAM_RAIL_OFF;
	out.push({ a: { x: xe, z: zAt(inner) }, b: { x: xe, z: zAt(outer) }, ya: y, yb: y });
	out.push(
		along(near(topLanding), topLanding.y, far(topLanding), topLanding.y, zAt(outer - TRAM_RAIL_OFF))
	);
	return out;
}

/** A tram stair rail's thickness as the pilot meets it: the panel, both faces a hair apart. */
const PANEL = 2 * TRAM_RAIL_OFF;
/** A sloped rail is met as level pieces no more than this apart in height, m. */
const PIECE_RISE = 0.25;

const extentBox = (e: Extent): Box =>
	box(
		{ x: (e.x0 + e.x1) / 2, y: (e.y0 + e.y1) / 2, z: (e.z0 + e.z1) / 2 },
		{ x: (e.x1 - e.x0) / 2, y: (e.y1 - e.y0) / 2, z: (e.z1 - e.z0) / 2 }
	);

/**
 * A rail line's boxes, `thick` through and `height` over its foot: a level
 * one as one box, a sloped one as level pieces each from its lower foot to
 * its higher top, so no gap opens under the slope. The lines are all along
 * x or z.
 */
export function railLineBoxes(l: RailLine, height: number, thick: number): Box[] {
	const n = Math.max(1, Math.ceil(Math.abs(l.yb - l.ya) / PIECE_RISE - 1e-9));
	const out: Box[] = [];
	for (let k = 0; k < n; k++) {
		const u0 = k / n,
			u1 = (k + 1) / n;
		const xa = l.a.x + (l.b.x - l.a.x) * u0,
			xb = l.a.x + (l.b.x - l.a.x) * u1;
		const za = l.a.z + (l.b.z - l.a.z) * u0,
			zb = l.a.z + (l.b.z - l.a.z) * u1;
		const ya = l.ya + (l.yb - l.ya) * u0,
			yb = l.ya + (l.yb - l.ya) * u1;
		const h = thick / 2;
		const alongX = Math.abs(l.b.z - l.a.z) < 1e-9;
		out.push(
			extentBox({
				x0: alongX ? Math.min(xa, xb) : xa - h,
				x1: alongX ? Math.max(xa, xb) : xa + h,
				y0: Math.min(ya, yb),
				y1: Math.max(ya, yb) + height,
				z0: alongX ? za - h : Math.min(za, zb),
				z1: alongX ? za + h : Math.max(za, zb)
			})
		);
	}
	return out;
}

/** The kinds of rail this module adds, each as a list of boxes (the shared checks walk each). */
export type CityRailKind = 'terrace' | 'overpass' | 'roadRamp' | 'tramStair';

/** Every rail of `kind` in `layout`, as the pilot meets it. */
export function cityRails(
	layout: CityLayout,
	kind: CityRailKind,
	{ tramStairs = true } = {}
): Box[] {
	const lv = levelsOf(layout);
	switch (kind) {
		case 'terrace':
			return lv.terraces.flatMap((t) => terraceRails(t, lv.ramps, lv.overpasses).map(extentBox));
		case 'overpass':
			return lv.overpasses.flatMap((o) => overpassRails(o).map(extentBox));
		case 'roadRamp':
			return lv.ramps.flatMap((r) => {
				const l = rampRail(r);
				return l ? railLineBoxes(l, BALUSTRADE.height, RAMP_RAIL_THICK) : [];
			});
		case 'tramStair': {
			const tram = lv.tram;
			if (!tram || !tramStairs) return [];
			return tram.stations.flatMap((s) =>
				tramStairRails(tram, s).flatMap((l) => railLineBoxes(l, BALUSTRADE.height, PANEL))
			);
		}
	}
}

export const CITY_RAIL_KINDS: readonly CityRailKind[] = [
	'terrace',
	'overpass',
	'roadRamp',
	'tramStair'
];

/** Every rail in `layout` the pilot walks against (#1089): the pilot's view only. */
export function barrierBoxes(
	layout: CityLayout,
	options: { tramStairs?: boolean } = {}
): WorldBox[] {
	return CITY_RAIL_KINDS.flatMap((k) =>
		cityRails(layout, k, options).map((b) => ({ box: b, layers: LAYER.FOOTWAY }))
	);
}
