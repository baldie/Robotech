/**
 * The Destroid's floor hatch (#1030): where in the seeded city the Destroid
 * Monster's lift comes up for the targeting beacon's strike cutscene.
 *
 * David, 2026-12-12: "industrial floor hatch shown on the street somewhere
 * far away from the action, it opens up revealing a lift."
 *
 * - **The sites** (`hatchSites`) are the city's own: every spot along its
 *   grid streets, crossings and between them, where the Monster's lift
 *   footprint (`clear` m round it on plan: its 24 m width and 22.1 m depth,
 *   turned any way, and a margin) is open street at street level: no
 *   building, no footbridge, tram beam, highway deck or gantry over it, no
 *   terrace, ramp, cut or tunnel mouth under it, not in a park, and off the
 *   hold's outermost streets. Nor does the opening, or where its doors slide
 *   to, reach the hold's walls, their closed road doors or the hull (#3134),
 *   or anything built on the street, such as a gantry's post (#3166).
 *   The same city, the same sites.
 * - **The pick** (`pickHatch`) for a beacon planted at a spot: the site
 *   nearest `at` m from it of those `min` to `max` m away on plan, well
 *   outside the beacon's `markRadius`, so the lift comes up far from the
 *   fight and out of the player's line of fire. Failing that, the farthest
 *   from the beacon past `min`; null when no site is that far.
 * - **Clear of foes** (#1181): given the live foes' positions, no site with
 *   one within `foeClear` m of its footprint (`hatchBlocked`). With every
 *   site in the band so blocked, the nearest clear one past `max`; with every
 *   site far enough blocked, the pick as if there were no foes.
 *
 * - **What stands on it** (`propsOnHatch`, #1129, #3077): every prop of the
 *   street, a car, a tree, a pole, a crate, a shelter or a checkpoint's piece,
 *   whose box reaches onto that footprint, over the opening or where its
 *   doors slide to. The city takes them away, silently, once the hatch is
 *   picked (core/city/street `clearHatch`): almost every site has a kerbside
 *   prop near it, so the sites keep them in and the pick clears them out. A
 *   planter is the shell's own geometry, which nothing takes away: no site
 *   has one within `clear` or in its doors' way.
 *
 * Engine-free. The hatch and its lift are invented (Canon.md), as the beacon is.
 */
import type { Placement } from '../city/dressing';
import { obbDistance, obbOverlap } from '../city/evacuation';
import { hullOverlaps } from '../city/hull';
import { itemSize } from '../city/kits';
import { PILASTER, type CityLayout, type Rect } from '../city/layout';
import { PLANTER } from '../city/solids';
import { mouthFootprints, mouthRects } from '../city/tunnel';
import type { Vec3 } from '../math';
import { localeOf } from '../world/locale';
import { gantryBoxes, highwayBoxes, levelBoxes } from '../world/structure';

export const HATCH = {
	/** Clear street round the hatch's centre on plan (m): the Monster's half-diagonal (16.3 m) and a margin. */
	clear: 19,
	/** Sites along a street this far apart (m). */
	every: 30,
	/** The pick: at least this far from the beacon on plan (m), the beacon's `markRadius` (190) and more. */
	min: 330,
	/** ...at most this far... */
	max: 900,
	/** ...and the nearest to this. */
	at: 480,
	/**
	 * No live foe within this far of the lift's footprint on plan (m, past
	 * `clear`, #1181): a Glaug's or a Regult's hull and legs (about 9 m from
	 * its centre) and a few strides of margin, so none stands on the rim.
	 */
	foeClear: 21,
	/** A prop standing higher than this over the street (m) is on a deck overhead, not on the hatch: over any stack of crates. */
	overhead: 4,
	/**
	 * The opening (#1030, drawn by render/city/strikeView): across and along
	 * its street (m). Its lift's shaft (core/spacy/shaft, #1747) is this on plan.
	 */
	wide: 28,
	long: 30
} as const;

export type HatchTuning = typeof HATCH;

/** A hatch site: its centre on the street, and the heading of the street it lies in. */
export interface HatchSite {
	readonly at: Vec3;
	/** The street's line on plan (radians about +y, 0 = +z): the hatch's doors part across it. */
	readonly yaw: number;
}

/** How far a point is from a rect on plan: 0 inside it. */
function rectGap(r: Rect, x: number, z: number): number {
	const dx = Math.max(r.x0 - x, 0, x - r.x1);
	const dz = Math.max(r.z0 - z, 0, z - r.z1);
	return Math.hypot(dx, dz);
}

/** The rect along a segment from (x0, z0) to (x1, z1), `half` m either side. */
function strip(x0: number, z0: number, x1: number, z1: number, half: number): Rect {
	return {
		x0: Math.min(x0, x1) - half,
		x1: Math.max(x0, x1) + half,
		z0: Math.min(z0, z1) - half,
		z1: Math.max(z0, z1) + half
	};
}

/** Everything in `layout` the lift's footprint must keep clear of, on plan. */
export function hatchObstacles(layout: CityLayout): Rect[] {
	const out: Rect[] = [];
	for (const b of layout.buildings) {
		out.push(b.lot);
		for (const p of b.parts) out.push(p);
	}
	for (const o of layout.open) if (o.kind === 'park') out.push(o);
	for (const p of layout.props)
		if (p.kind === 'planter') out.push(strip(p.x, p.z, p.x, p.z, PLANTER.half * p.size));
	out.push(...layout.bridges, ...layout.gantries);
	const hw = layout.highway;
	if (hw) {
		for (const s of hw.spans) {
			const hx = (Math.sin(s.yaw) * s.length) / 2,
				hz = (Math.cos(s.yaw) * s.length) / 2;
			out.push(strip(s.x - hx, s.z - hz, s.x + hx, s.z + hz, hw.width / 2));
		}
		for (const p of hw.pylons) out.push(strip(p.x, p.z, p.x, p.z, 3));
	}
	const lv = layout.levels;
	if (lv) {
		out.push(...lv.terraces, ...lv.ramps, ...lv.overpasses);
		const tram = lv.tram;
		// The beam down the street's crown, its stations' platforms and stairs either side.
		if (tram) out.push(strip(tram.x0, tram.z, tram.x1, tram.z, 9));
	}
	if (layout.tunnel) out.push(...mouthRects(layout.tunnel));
	return out;
}

/**
 * Everything built in `layout` that stands on the street, on plan (#3166):
 * what the hatch's doors would slide into. A beam, a deck or a storey
 * `overhead` is none of it: the doors pass under those.
 */
function doorObstacles(layout: CityLayout, t: HatchTuning): Rect[] {
	const out: Rect[] = [];
	for (const b of layout.buildings) {
		out.push(b.lot);
		for (const p of b.parts) if (p.y0 < t.overhead) out.push(p);
	}
	for (const p of layout.props)
		if (p.kind === 'planter') out.push(strip(p.x, p.z, p.x, p.z, PLANTER.half * p.size));
	// The gantries' posts, the highway's pylons, the terraces, ramps, stairs and the tram's pylons.
	for (const { box: b } of [...gantryBoxes(layout), ...highwayBoxes(layout), ...levelBoxes(layout)])
		// None of these is turned but the highway's deck, which is overhead.
		if (b.center.y - b.half.y < t.overhead)
			out.push({
				x0: b.center.x - b.half.x,
				x1: b.center.x + b.half.x,
				z0: b.center.z - b.half.z,
				z1: b.center.z + b.half.z
			});
	if (layout.tunnel) out.push(...mouthFootprints(layout.tunnel));
	return out;
}

/** What a hatch at (x, z) on a street along `axis` covers, its doors slid open: `across` m either side of the street's line. */
function doorsAt(axis: 'x' | 'z', x: number, z: number, across: number, t: HatchTuning): Rect {
	const hx = axis === 'x' ? t.long : across,
		hz = axis === 'x' ? across : t.long;
	return { x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz };
}

/**
 * Whether a hatch at (x, z) on a street along `axis` reaches the hold's edge
 * (#3134): its footprint, `clear` m either side, or its doors slid open, half
 * its length past either end, over the walls with their pilasters, dressing
 * and end doors (`wallBands`), or the hull's corners and bulges with the
 * dressing on them. Never in a place with no walls.
 */
function meetsHold(layout: CityLayout, axis: 'x' | 'z', x: number, z: number, t: HatchTuning) {
	const r = doorsAt(axis, x, z, t.clear, t);
	if (localeOf(layout).wallBands.some((b) => rectsMeet(b, r))) return true;
	// The hull's plateaus are dressed as the walls are, no deeper than a pilaster.
	const d = PILASTER.depth;
	return (
		!!layout.hull &&
		hullOverlaps(layout.hull, { x0: r.x0 - d, x1: r.x1 + d, z0: r.z0 - d, z1: r.z1 + d })
	);
}

const rectsMeet = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;

/**
 * Every hatch site in `layout`, its street at `ground`: along each grid
 * street but the hold's outermost, every `every` m, where `clear` m round it
 * on plan keeps off every obstacle (`hatchObstacles`), its opening and
 * doors keep off everything built on the street (`doorObstacles`), and it and
 * its doors keep off the hold's edge (`meetsHold`).
 */
export function hatchSites(layout: CityLayout, ground = 0, t: HatchTuning = HATCH): HatchSite[] {
	const obstacles = hatchObstacles(layout);
	const built = doorObstacles(layout, t);
	const lines = (axis: 'x' | 'z') =>
		layout.streets
			.filter((s) => s.axis === axis)
			.map((s) => s.at)
			.sort((a, b) => a - b);
	// The outermost streets run along the hold's walls: never there.
	const inner = (axis: 'x' | 'z') => {
		const l = lines(axis);
		return { lo: l[0] ?? -Infinity, hi: l[l.length - 1] ?? Infinity };
	};
	const xb = inner('z'),
		zb = inner('x');
	const out: HatchSite[] = [];
	const seen = new Set<string>();
	for (const s of layout.streets) {
		const xLine = s.axis === 'z';
		const bound = xLine ? xb : zb;
		if (s.at <= bound.lo || s.at >= bound.hi) continue;
		const span = s.to - s.from;
		const n = Math.max(1, Math.floor(span / t.every));
		for (let k = 0; k <= n; k++) {
			const along = s.from + (span * k) / n;
			const x = xLine ? s.at : along,
				z = xLine ? along : s.at;
			const key = `${Math.round(x)},${Math.round(z)}`;
			if (seen.has(key)) continue;
			seen.add(key);
			if (obstacles.some((r) => rectGap(r, x, z) < t.clear)) continue;
			const doors = doorsAt(s.axis, x, z, t.wide / 2, t);
			if (built.some((r) => rectsMeet(r, doors))) continue;
			if (meetsHold(layout, s.axis, x, z, t)) continue;
			// A street along x runs on +x: its yaw a quarter turn from +z.
			out.push({ at: { x, y: ground, z }, yaw: xLine ? 0 : Math.PI / 2 });
		}
	}
	return out;
}

/** Today's pick (#1030) of `sites`: the nearest `at` of those `min` to `max` away; else the farthest past `min`. */
function pickBand(sites: readonly HatchSite[], beacon: Vec3, t: HatchTuning): HatchSite | null {
	let best: HatchSite | null = null;
	let score = Infinity;
	let far: HatchSite | null = null;
	let farD = -Infinity;
	for (const s of sites) {
		const d = Math.hypot(s.at.x - beacon.x, s.at.z - beacon.z);
		if (d < t.min) continue;
		if (d > farD) {
			farD = d;
			far = s;
		}
		if (d > t.max) continue;
		const k = Math.abs(d - t.at);
		if (k < score) {
			score = k;
			best = s;
		}
	}
	return best ?? far;
}

/** Whether a foe stands within `foeClear` m of `site`'s lift footprint on plan (#1181). */
export function hatchBlocked(
	site: HatchSite,
	foes: readonly Vec3[],
	t: HatchTuning = HATCH
): boolean {
	const r = t.clear + t.foeClear;
	return foes.some((f) => Math.hypot(f.x - site.at.x, f.z - site.at.z) < r);
}

/**
 * The hatch for a beacon planted at `beacon`, of `sites`, with the live foes
 * standing at `foes` (#1181): see the module's note.
 */
export function pickHatch(
	sites: readonly HatchSite[],
	beacon: Vec3,
	foes: readonly Vec3[] = [],
	t: HatchTuning = HATCH
): HatchSite | null {
	const open = foes.length ? sites.filter((s) => !hatchBlocked(s, foes, t)) : sites;
	// No foe near any site: today's pick.
	if (open.length === sites.length) return pickBand(sites, beacon, t);
	let best: HatchSite | null = null;
	let bestD = Infinity;
	for (const s of open) {
		const d = Math.hypot(s.at.x - beacon.x, s.at.z - beacon.z);
		if (d < t.min) continue;
		// In the band: the nearest `at`, as ever.
		if (d <= t.max) return pickBand(open, beacon, t);
		// Past it: the nearest one, should nothing in the band be clear.
		if (d < bestD) {
			bestD = d;
			best = s;
		}
	}
	// Every site far enough has a foe on it: today's pick, foes or not.
	return best ?? pickBand(sites, beacon, t);
}

/**
 * Every prop of `placements` whose box, turned to its heading, reaches onto
 * `site`'s footprint (#1129, #3077): within `clear` m of its centre on plan,
 * as the sites keep it clear of everything else, or over the opening and its
 * doors, which slide out along the street half its length past either end
 * (render/city/strikeView). Whatever kind it is: nothing may stand over the
 * shaft or through a door. Only what is on a deck `overhead` is left alone.
 */
export function propsOnHatch<P extends Placement>(
	placements: readonly P[],
	site: HatchSite,
	t: HatchTuning = HATCH
): P[] {
	const { x, y, z } = site.at;
	const doors = { x, z, yaw: site.yaw, hw: t.wide / 2, hd: t.long };
	return placements.filter((p) => {
		if (p.y > y + t.overhead) return false;
		const [w, , d] = itemSize(p.item);
		const box = { x: p.x, z: p.z, yaw: p.yaw, hw: (w * p.scale) / 2, hd: (d * p.scale) / 2 };
		return obbDistance(box, x, z) < t.clear || obbOverlap(doors, box);
	});
}
