/**
 * Which buildings are homes (#1290, the city upgrade's slice 7). Macross City
 * had offices on every upper floor; people lived here too. A seeded share of
 * the low buildings away from the boulevard are marked residential, and their
 * upper `open` and `corridor` floors are furnished as flats (core/city/rooms):
 * living rooms, kitchens and bedrooms. The boulevard's frontage and the
 * towers stay offices.
 *
 * Decided per building on a stream of its own (`seed * 1290 + id`), so no
 * street, lot, sign or pickup moves.
 *
 * Taste call (pacing, silhouettes): the share and the limits are a guess, not
 * yet seen by David (Taste.md).
 */
import { seeded } from '../breach/random';
import { localeOf } from '../world/locale';
import type { CityLayout } from './layout';

export const HOMES = {
	/** The tallest building that can be a home, roof over its ground (m). */
	tallest: 40,
	/** The share of the buildings that qualify that are homes. */
	share: 0.5,
	/** Kept this far from the boulevard's kerb (m): its frontage is offices and shops. */
	offBoulevard: 25
} as const;

/** The seeded stream that marks a building a home (#1290): its own, so nothing else moves. */
export const homeSeed = (seed: number, id: number): number =>
	(Math.imul(seed, 1290) + 1290 + id) >>> 0;

/** Is building `id` a home (#1290)? Never a depot, a tower, or on the boulevard. */
export function isHome(layout: CityLayout, id: number): boolean {
	const b = layout.buildings[id];
	if (!b || b.depot || b.bunker || !b.parts.length) return false;
	// Where nobody has lived for years (#2892) every building was somebody's house,
	// except the town's one corporate office (#3444).
	if (localeOf(layout).abandoned) return !b.office;
	const ground = b.parts[0]!.y0;
	const top = Math.max(...b.parts.map((p) => p.y1)) - ground;
	if (top > HOMES.tallest) return false;
	for (const s of layout.streets) {
		if (s.axis !== 'x' || s.median <= 0) continue;
		const kerb = s.width / 2;
		const near = Math.min(Math.abs(b.lot.z0 - s.at), Math.abs(b.lot.z1 - s.at));
		const spans = b.lot.z0 < s.at && b.lot.z1 > s.at;
		if (spans || near - kerb < HOMES.offBoulevard) return false;
	}
	return seeded(homeSeed(layout.seed, id))() < HOMES.share;
}
