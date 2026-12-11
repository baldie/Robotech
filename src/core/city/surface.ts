import type { Vec3 } from '../math';
import type { CityLayout, Part } from './layout';
import { wallTopAt } from './stairFrame';
import { inMedian } from './ways';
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

/** A foot this near (m) over a lawn's top or a garden roof is on it. */
const ON_GRASS = 0.8;

/**
 * What a foot at `at` comes down on (#416): grass on a park's lawn, the
 * boulevard's planted median or a garden roof (render/city/build lays the
 * grass there); concrete everywhere else, the streets, the sidewalks, the
 * plazas, the roofs and every floor indoors. Glass is the caller's: it is
 * the glitter a broken pane left, not the ground (core/city/glass).
 */
export function groundSurface(layout: CityLayout, at: Vec3): Exclude<StepSurface, 'glass'> {
	const inRect = (r: { x0: number; x1: number; z0: number; z1: number }) =>
		at.x >= r.x0 && at.x <= r.x1 && at.z >= r.z0 && at.z <= r.z1;
	// A park is an open block, nothing over its lawn, terrace or not.
	for (const o of layout.open) if (o.kind === 'park' && inRect(o)) return 'grass';
	// The median lies at street level: a foot up on the highway over it is not on it.
	if (at.y <= 0.6 + ON_GRASS) {
		for (const s of layout.streets) {
			if (s.median <= 0) continue;
			const half = s.median / 2;
			const strip =
				s.axis === 'x'
					? { x0: s.from + 6, x1: s.to - 6, z0: s.at - half, z1: s.at + half }
					: { x0: s.at - half, x1: s.at + half, z0: s.from + 6, z1: s.to - 6 };
			if (inRect(strip)) return 'grass';
		}
		// The avenue's median (#664), turned to its heading.
		for (const w of layout.ways ?? []) if (inMedian(w, at.x, at.z)) return 'grass';
	}
	for (const b of layout.buildings) {
		if (b.roof !== 'garden') continue;
		const top = b.parts[b.parts.length - 1];
		if (top && inRect(top) && Math.abs(at.y - top.y1) <= ON_GRASS) return 'grass';
	}
	return 'concrete';
}
