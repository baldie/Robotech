import type { Vec3 } from '../math';
import type { Building, CityLayout, Part } from './layout';
import { wallTopAt } from './stairFrame';
import type { PlaceDef } from '../place/kinds';
import { grassAreas, overGrass } from './grass';
import type { Surface } from '../audio/city';

/** A point this near (m) a building's surface is on it. */
export const SURFACE_REACH = 2.5;
/** On the top face, and no more than this (m) under it, is the roof; lower is the wall. */
const ROOF_BAND = 0.6;

/**
 * Whether `at` lies on a building's wall or roof (#225), or on neither:
 * the nearest of `parts` within SURFACE_REACH, the roof if the point is over
 * its footprint at its top, else the wall. Boxes only, as the collision
 * proxies are; a cylinder is its rect, a wedge its rect under its slanted roof
 * (#793), the slant its roof.
 */
export function surfaceAt(parts: readonly Part[], at: Vec3): Surface | null {
	let best = SURFACE_REACH;
	let found: Surface | null = null;
	for (const p of parts) {
		const dx = Math.max(p.x0 - at.x, 0, at.x - p.x1);
		const dz = Math.max(p.z0 - at.z, 0, at.z - p.z1);
		const top = wallTopAt(p, at.x, at.z);
		const dy = Math.max(p.y0 - at.y, 0, at.y - top);
		const d = Math.hypot(dx, dy, dz);
		if (d > best) continue;
		best = d;
		found = dx === 0 && dz === 0 && at.y >= top - ROOF_BAND ? 'roof' : 'wall';
	}
	return found;
}

const PARTS = new WeakMap<CityLayout, readonly Part[]>();

/** Every part of every building in `layout`, flat, kept per layout. */
export function buildingParts(layout: CityLayout): readonly Part[] {
	let parts = PARTS.get(layout);
	if (!parts) {
		parts = layout.buildings.flatMap((b) => b.parts);
		PARTS.set(layout, parts);
	}
	return parts;
}

/** A foot this near (m) over a median's top or a garden roof is on it. */
const ON_GRASS = 0.8;

/**
 * What a foot at `at` comes down on (#416): grass over a patch the city draws
 * green (core/city/grass, #1038: a park's lawn, a piece of a median, a garden
 * roof); concrete everywhere else, the streets, the sidewalks, the plazas,
 * every gap in a median, the roofs (indoors is footSurface's, #1257). Glass is the
 * caller's: it is the glitter a broken pane left, not the ground
 * (core/city/glass).
 */
export function groundSurface(layout: CityLayout, at: Vec3): 'grass' | 'concrete' {
	for (const a of grassAreas(layout)) {
		if (!overGrass(a, at.x, at.z)) continue;
		// A park is an open block, nothing over its lawn, terrace or not.
		if (a.kind === 'park') return 'grass';
		// A median lies at street level: a foot up on the highway over it is not on it.
		if (a.kind === 'median' ? at.y <= a.y + ON_GRASS : Math.abs(at.y - a.y) <= ON_GRASS)
			return 'grass';
	}
	return 'concrete';
}

/** A foot this far (m) inside a building's walls and more under its roof is indoors. */
const INDOORS_IN = 0.3;

/** A building's inside (#1763): a floor within its walls, under its roof. You can shoot indoors. */
export const INTERIOR_PLACE: PlaceDef<'interior'> = {
	kind: 'interior',
	within: ['street'],
	rules: { canShoot: true, indoors: true, floor: 'indoor' }
};

/** A depot's bunker room under its apron (#1763, core/city/bunker). */
export const BUNKER_PLACE: PlaceDef<'bunker'> = {
	kind: 'bunker',
	within: ['street'],
	rules: { canShoot: true, indoors: true, floor: 'indoor' }
};

/**
 * Whether `at` is down in a depot's bunker room (core/city/bunker), under its
 * apron: within the room's walls, below the street and no lower than its
 * floor (#1763: the hangar's hall, dug deeper under the same lot, is not the
 * room). A shape test only: the place it is (core/place) carries the rules.
 */
export function inBunkerRoom(b: Building, at: Vec3): boolean {
	const bunker = b.bunker;
	if (!bunker) return false;
	const room = bunker.room;
	return (
		at.y < bunker.ground - ROOF_BAND &&
		at.y >= bunker.deep - ROOF_BAND &&
		at.x > room.x0 &&
		at.x < room.x1 &&
		at.z > room.z0 &&
		at.z < room.z1
	);
}

/**
 * Whether `at` is on a floor within one of `b`'s parts: inside its walls and
 * under its roof (a roof is outdoors, ROOF_BAND). A shape test only: the
 * place it is (core/place) carries the rules.
 */
export function inBuildingParts(b: Building, at: Vec3): boolean {
	const { lot } = b;
	if (at.x < lot.x0 || at.x > lot.x1 || at.z < lot.z0 || at.z > lot.z1) return false;
	for (const p of b.parts)
		if (
			at.x > p.x0 + INDOORS_IN &&
			at.x < p.x1 - INDOORS_IN &&
			at.z > p.z0 + INDOORS_IN &&
			at.z < p.z1 - INDOORS_IN &&
			at.y >= p.y0 - ROOF_BAND &&
			at.y < wallTopAt(p, at.x, at.z) - ROOF_BAND
		)
			return true;
	return false;
}

/**
 * Whether a foot at `at` is on a floor inside a building (#1257): within a
 * part's walls, under its roof, or down in a depot's bunker room under its
 * apron. The two shape tests above, over every building.
 */
export function indoorsAt(layout: Pick<CityLayout, 'buildings'>, at: Vec3): boolean {
	for (const b of layout.buildings) {
		const { lot } = b;
		if (at.x < lot.x0 || at.x > lot.x1 || at.z < lot.z0 || at.z > lot.z1) continue;
		if (inBunkerRoom(b, at) || inBuildingParts(b, at)) return true;
	}
	return false;
}
