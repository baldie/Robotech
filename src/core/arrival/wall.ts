/**
 * The way into Macross City high on the hold's end wall (#594). David: "the
 * hole should move from being in the ceiling of the city biome to the wall of
 * the city biome, but just like really high up so it's near the ceiling. And
 * then whenever the new wave comes in, it should be open again, and then the
 * doors close behind the intruders."
 *
 * The fighter flies in through the side of the SDF-1 and comes out of this
 * opening still flying forward, high over the whole city, before gravity takes
 * it down into the streets: the other end of the same flight. Every later
 * wave comes in through it too; between waves its doors are shut, a landmark
 * of where the next attack will come from (arrival/doors).
 *
 * The -x end wall, opposite the window wall, as near the boulevard's line as
 * it goes, so the first view inside is the one the ceiling's hole gave: down
 * the length of the hold to the window wall and the battle beyond it. Just
 * under the ceiling's ribs, so the whole city is below it.
 *
 * Its own module, like arrival/ceiling: it reads the city's layout, which only
 * the city's lazy chunk carries. Standard (#594, David asked for it);
 * `?entry=ceiling` is the kill switch back to the ceiling's hole (#215).
 *
 * Taste call (taste:silhouettes, taste:pacing): its size and height are
 * guesses, not yet seen by David.
 */
import type { CeilingBreach } from './arrival';
import { ceilingBreach } from './ceiling';
import { wallFlats } from '../city/hull';
import { CITY, type CityLayout } from '../city/layout';
import { clamp } from '../math';
import type { RaidHall } from '../waves/raid';
import { WAVES } from '../waves/waves';

export const WALL_BREACH = {
	/** Its top stands this far under the ceiling plate: clear of the ribs (9 m deep). */
	under: 16,
	/** Half its height and half its width, metres: the doors' frame. */
	half: { y: 22, z: 40 },
	/** It keeps this far off either long wall, and off the hull's rounded corners where they meet the end wall (#1177). */
	margin: 80
} as const;

/**
 * The opening high on the -x end wall: its centre on the wall's face, heading
 * down the hold, on the flat of the wall between the hull's rounded corners
 * (#1177), `margin` clear of either.
 */
export function wallBreach(layout: CityLayout): CeilingBreach {
	const { half, under, margin } = WALL_BREACH;
	const boulevard = layout.streets.find((s) => s.median > 0);
	const [from, to] = wallFlats(layout.hull).end[0]!;
	const z = clamp(boulevard?.at ?? 0, from + margin + half.z, to - margin - half.z);
	return {
		kind: 'wall',
		hole: { x: CITY.x0, y: CITY.ceiling - under - half.y, z },
		half: { x: 0, y: half.y, z: half.z },
		heading: { x: 1, y: 0, z: 0 }
	};
}

/**
 * The hold's walls as the raids see them (#834, #1177): its ends, its
 * ceiling, and the flat stretches of its walls a later wave's hole may open
 * in, off every curve of this city's hull.
 */
export function raidHall(layout: CityLayout): RaidHall {
	const { x0, x1, z0, z1, ceiling } = CITY;
	return { x0, x1, z0, z1, ceiling, flats: wallFlats(layout.hull) };
}

export type EntryKind = 'wall' | 'ceiling';

/** The way in (#594): the wall's opening, or with `?entry=ceiling` the ceiling's hole as before. */
export function pickEntry(search: string): EntryKind {
	const raw = new URLSearchParams(search).get('entry')?.trim().toLowerCase();
	return raw === 'ceiling' ? 'ceiling' : 'wall';
}

/** The city's way in, of the kind picked. */
export function cityEntry(layout: CityLayout, kind: EntryKind): CeilingBreach {
	return kind === 'ceiling' ? ceilingBreach(layout) : wallBreach(layout);
}

/**
 * Where a wave coming in through it reaches the streets' height, on plan:
 * under the hole for the ceiling's, which they fall straight through; out
 * along the heading for the wall's, which they fly through first (core/waves).
 */
export function landing(breach: CeilingBreach): { x: number; z: number } {
	if (breach.kind !== 'wall') return { x: breach.hole.x, z: breach.hole.z };
	const { reach } = WAVES.wall;
	return {
		x: breach.hole.x + breach.heading.x * reach,
		z: breach.hole.z + breach.heading.z * reach
	};
}
