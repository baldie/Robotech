// Placement rules for a randomized Macross City (#439): where things go so a
// run feels fair and spread out. Scout's call, on David's "whatever you
// suggest": loose zones plus a minimum distance. Things keep a minimum gap
// from each other and from whatever they must stay clear of; where exactly
// they land is the seed's.
//
// Every rule of #439 places through `spread`, each with its own spacing and
// its own `keepFrom`, `near` and `where`:
//
// 1. Protoculture spread out (city/protoculture, PROTOCULTURE_SPREAD).
// 2. The record store far from the stereo (cassette/sites, CASSETTE.apart).
// 3. No patrol in sight of the arrival (guide/entry: the intruder starts past
//    a lock's reach and behind the buildings; the waves drop in later).
// 4. The spare's bay away from where the machine was parked (spare/spare
//    placeBay, SPARE.near).
// 5. Supplies spread evenly, some near the likely fights, missiles at the
//    roadside or a cache, never in an office (city/supplies, `near`).
// 6. The best pickups off dead ends (city/reach `deadEndLot`, as a `where`).
// 7. Every key item reached on legs, no afterburner (city/reach `onLegs`,
//    `lotOnLegs`, as a `where`).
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

export interface SpreadRule<T = unknown> {
	/** No two picks closer than this, footprint to footprint (m). */
	readonly spacing: number;
	/** At most this many picks; all that fit, if left out. */
	readonly max?: number;
	/** Places to stay clear of, each with its own distance (m): a landing, another piece's picks. */
	readonly keepFrom?: readonly { readonly area: Rect; readonly distance: number }[];
	/**
	 * Places that should each get a pick close by (rule 5: the likely fights).
	 * Each is served first, in order, by a candidate within its `within`
	 * that keeps every other rule; none such, it goes without.
	 */
	readonly near?: readonly { readonly area: Rect; readonly within: number }[];
	/**
	 * Even cover (rule 5): each pick the best of this many tries, the one
	 * farthest from the picks before it (Mitchell's best candidate), so a
	 * handful of picks leaves no wide hole. Left out, the first that fits.
	 */
	readonly even?: number;
	/** Only candidates this passes may be picked (rules 6 and 7: off dead ends, reached on legs). */
	readonly where?: (t: T) => boolean;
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
	rule: SpreadRule<T>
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
	const where = rule.where;
	const fits = (i: number) => {
		if (taken.includes(i)) return null;
		if (where && !where(candidates[i]!)) return null;
		const a = area(candidates[i]!);
		if (keep.some((k) => gap(a, k.area) < k.distance)) return null;
		if (areas.some((b) => gap(a, b) < rule.spacing)) return null;
		return a;
	};
	const take = (i: number, a: Rect) => {
		taken.push(i);
		areas.push(a);
	};
	// The places that want one close by first, each from the same shuffled order.
	for (const n of rule.near ?? []) {
		if (taken.length >= max) break;
		for (const i of order) {
			const a = fits(i);
			if (a && gap(a, n.area) <= n.within) {
				take(i, a);
				break;
			}
		}
	}
	if (rule.even && rule.even > 1) {
		const tries = rule.even;
		const far = (a: Rect) => Math.min(Infinity, ...areas.map((b) => gap(a, b)));
		while (taken.length < max) {
			let best: { i: number; a: Rect; d: number } | null = null;
			for (let k = 0; k < tries; k++) {
				const i = order[Math.floor(rnd() * order.length)]!;
				const a = fits(i);
				if (!a) continue;
				const d = far(a);
				if (!best || d > best.d) best = { i, a, d };
			}
			if (!best) {
				// The tries all missed: the first that still fits, if any.
				const i = order.find((j) => fits(j));
				if (i === undefined) break;
				best = { i, a: fits(i)!, d: 0 };
			}
			take(best.i, best.a);
		}
	} else
		for (const i of order) {
			if (taken.length >= max) break;
			const a = fits(i);
			if (a) take(i, a);
		}
	return taken.sort((a, b) => a - b).map((i) => candidates[i]!);
}
