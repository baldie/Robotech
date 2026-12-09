// Placement rules for a randomized Macross City (#439): where things go so a
// run feels fair and spread out. Scout's call, on David's "whatever you
// suggest": loose zones plus a minimum distance. Things keep a minimum gap
// from each other and from whatever they must stay clear of; where exactly
// they land is the seed's.
//
// Rule 1 (protoculture spread across the city) is the first user
// (city/protoculture). The rest of #439 (record store far from the stereo, no
// patrol in sight of the landing, bay doors away from where players park,
// pickups spread evenly) should place their pieces through `spread` from their
// first day, each with its own spacing and its own `keepFrom`.
//
// Engine-free and seeded: the same candidates, rule and stream give the same
// picks.
import type { Rect } from './layout';

/** The gap on plan between two footprints (m): 0 if they touch or overlap. A point is a rect of no size. */
export function gap(a: Rect, b: Rect): number {
	return Math.hypot(Math.max(a.x0 - b.x1, 0, b.x0 - a.x1), Math.max(a.z0 - b.z1, 0, b.z0 - a.z1));
}

/** A point on plan, as a footprint of no size. */
export const point = (x: number, z: number): Rect => ({ x0: x, x1: x, z0: z, z1: z });

export interface SpreadRule {
	/** No two picks closer than this, footprint to footprint (m). */
	readonly spacing: number;
	/** At most this many picks; all that fit, if left out. */
	readonly max?: number;
	/** Places to stay clear of, each with its own distance (m): a landing, another piece's picks. */
	readonly keepFrom?: readonly { readonly area: Rect; readonly distance: number }[];
}

/**
 * Picks among `candidates` so no two are within `spacing` of each other and
 * none within its distance of a `keepFrom` place: the candidates in a shuffled
 * order, each taken if it keeps clear of those taken before it. Random
 * sequential addition, so the picks fill the city loosely, with no grid and
 * no clusters. Returned in the candidates' order. Consumes `rnd`.
 */
export function spread<T>(
	candidates: readonly T[],
	area: (t: T) => Rect,
	rnd: () => number,
	rule: SpreadRule
): T[] {
	const order = candidates.map((_, i) => i);
	for (let i = order.length - 1; i > 0; i--) {
		const j = Math.floor(rnd() * (i + 1));
		[order[i], order[j]] = [order[j]!, order[i]!];
	}
	const max = rule.max ?? Infinity;
	const keep = rule.keepFrom ?? [];
	const taken: number[] = [];
	const areas: Rect[] = [];
	for (const i of order) {
		if (taken.length >= max) break;
		const a = area(candidates[i]!);
		if (keep.some((k) => gap(a, k.area) < k.distance)) continue;
		if (areas.some((b) => gap(a, b) < rule.spacing)) continue;
		taken.push(i);
		areas.push(a);
	}
	return taken.sort((a, b) => a - b).map((i) => candidates[i]!);
}
