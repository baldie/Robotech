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
 *   hold's outermost streets. The same city, the same sites.
 * - **The pick** (`pickHatch`) for a beacon planted at a spot: the site
 *   nearest `at` m from it of those `min` to `max` m away on plan, well
 *   outside the beacon's `markRadius`, so the lift comes up far from the
 *   fight and out of the player's line of fire. Failing that, the farthest
 *   from the beacon past `min`; null when no site is that far.
 *
 * - **The cars on it** (`carsOnHatch`, #1129): every car of the city's,
 *   parked, jammed or any other, whose box reaches onto that footprint. The
 *   city takes them away, silently, once the hatch is picked (render/city
 *   breakablesView `clear`): almost every site has a kerbside car near it,
 *   so the sites keep them in and the pick clears them out.
 *
 * Engine-free. The hatch and its lift are invented (Canon.md), as the beacon is.
 */
import type { Placement } from '../city/dressing';
import { obbDistance } from '../city/evacuation';
import { isCar, itemSize } from '../city/kits';
import type { CityLayout, Rect } from '../city/layout';
import { mouthRects } from '../city/tunnel';
import type { Vec3 } from '../math';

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
	at: 480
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
 * Every hatch site in `layout`, its street at `ground`: along each grid
 * street but the hold's outermost, every `every` m, where `clear` m round it
 * on plan keeps off every obstacle (`hatchObstacles`).
 */
export function hatchSites(layout: CityLayout, ground = 0, t: HatchTuning = HATCH): HatchSite[] {
	const obstacles = hatchObstacles(layout);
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
			// A street along x runs on +x: its yaw a quarter turn from +z.
			out.push({ at: { x, y: ground, z }, yaw: xLine ? 0 : Math.PI / 2 });
		}
	}
	return out;
}

/** The hatch for a beacon planted at `beacon`, of `sites`: see the module's note. */
export function pickHatch(
	sites: readonly HatchSite[],
	beacon: Vec3,
	t: HatchTuning = HATCH
): HatchSite | null {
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

/**
 * Every car of `placements` whose box, turned to its heading, reaches onto
 * `site`'s footprint (#1129): within `clear` m of its centre on plan, as the
 * sites keep it clear of everything else. Anything not a car is left alone.
 */
export function carsOnHatch<P extends Placement>(
	placements: readonly P[],
	site: HatchSite,
	t: HatchTuning = HATCH
): P[] {
	return placements.filter((p) => {
		if (!isCar(p.item)) return false;
		const [w, , d] = itemSize(p.item);
		const box = { x: p.x, z: p.z, yaw: p.yaw, hw: (w * p.scale) / 2, hd: (d * p.scale) / 2 };
		return obbDistance(box, site.at.x, site.at.z) < t.clear;
	});
}
