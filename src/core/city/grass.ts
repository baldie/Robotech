/**
 * Where the city's grass is (#1038): one list, made once per layout from what
 * render/city/build draws green. A park's lawn, every piece of a street's
 * median (open where a way crosses it and over the tunnel's mouths, as
 * core/city/ground lays it), the avenue's turned median, and a garden roof.
 * build.ts picks its grass faces with `grassSlab` and `gardenRoof`, and
 * everything that asks "is this grass" (core/city/surface groundSurface: the
 * footsteps, the bullet scuffs, the cracks, the impact sounds) reads
 * `grassAreas`, so the two cannot drift. Engine-free.
 */
import { groundSlabs, type GroundSlab } from './ground';
import type { Building, CityLayout, Part } from './layout';
import type { XZ } from './ways';

export interface GrassArea {
	readonly kind: 'park' | 'median' | 'roof';
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
	/** The grass's top. */
	readonly y: number;
	/** Its footprint when it is no rectangle (the avenue's turned median): convex; x/z are its box. */
	readonly poly?: readonly XZ[];
}

/** Whether build.ts lays a slab of raised ground as grass: the lawns and the medians, not the paving. */
export function grassSlab(g: GroundSlab): boolean {
	return g.kind !== 'paving';
}

/**
 * The part a building's garden roof tops, or null when it has none drawn:
 * a depot is its own prefab, whatever its roof says (render/city/build).
 */
export function gardenRoof(b: Building): Part | null {
	if (b.roof !== 'garden' || b.depot) return null;
	return b.parts[b.parts.length - 1] ?? null;
}

const AREAS = new WeakMap<CityLayout, readonly GrassArea[]>();

/** Every patch of grass the city draws, kept per layout. */
export function grassAreas(layout: CityLayout): readonly GrassArea[] {
	let out = AREAS.get(layout);
	if (out) return out;
	const list: GrassArea[] = [];
	for (const g of groundSlabs(layout)) {
		if (!grassSlab(g)) continue;
		list.push({
			kind: g.kind === 'park' ? 'park' : 'median',
			x0: g.x0,
			x1: g.x1,
			z0: g.z0,
			z1: g.z1,
			y: g.y1,
			...(g.poly ? { poly: g.poly } : {})
		});
	}
	for (const b of layout.buildings) {
		const top = gardenRoof(b);
		if (top) list.push({ kind: 'roof', x0: top.x0, x1: top.x1, z0: top.z0, z1: top.z1, y: top.y1 });
	}
	out = list;
	AREAS.set(layout, out);
	return out;
}

/** Whether (x, z) lies on an area's footprint, edges included. */
export function overGrass(a: Omit<GrassArea, 'kind' | 'y'>, x: number, z: number): boolean {
	if (x < a.x0 || x > a.x1 || z < a.z0 || z > a.z1) return false;
	if (!a.poly) return true;
	// Convex: on one side of every edge.
	let sign = 0;
	const p = a.poly;
	for (let i = 0; i < p.length; i++) {
		const [ax, az] = p[i]!,
			[bx, bz] = p[(i + 1) % p.length]!;
		const c = (bx - ax) * (z - az) - (bz - az) * (x - ax);
		if (Math.abs(c) < 1e-9) continue;
		const s = Math.sign(c);
		if (sign && s !== sign) return false;
		sign = s;
	}
	return true;
}
