import type { Vec3 } from '../math';
import type { CityLayout, Part } from './layout';
import { wallTopAt } from './stairFrame';
import { grassAreas, overGrass } from './grass';
import type { StepSurface } from '../audio/steps';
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

/**
 * Whether a foot at `at` is on a floor inside a building (#1257): within a
 * part's walls, under its roof (a roof is outdoors, ROOF_BAND), or down in a
 * depot's bunker room under its apron (core/city/bunker).
 */
export function indoorsAt(layout: CityLayout, at: Vec3): boolean {
	for (const b of layout.buildings) {
		const { lot } = b;
		if (at.x < lot.x0 || at.x > lot.x1 || at.z < lot.z0 || at.z > lot.z1) continue;
		const room = b.bunker?.room;
		if (
			room &&
			at.y < b.bunker!.ground - ROOF_BAND &&
			at.x > room.x0 &&
			at.x < room.x1 &&
			at.z > room.z0 &&
			at.z < room.z1
		)
			return true;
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
	}
	return false;
}

/**
 * What the pilot's foot comes down on (#1257): metal on a lift car's floor
 * (`inLift`), the indoor floor inside a building (`indoorsAt`), else the
 * ground's (`groundSurface`: grass or concrete). Glass is the caller's, over all.
 */
export function footSurface(
	layout: CityLayout,
	at: Vec3,
	inLift = false
): Exclude<StepSurface, 'glass'> {
	if (inLift) return 'metal';
	if (indoorsAt(layout, at)) return 'indoor';
	return groundSurface(layout, at);
}
