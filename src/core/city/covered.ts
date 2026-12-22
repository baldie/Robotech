/**
 * The city's covered spaces (#1085): where a roof stands between a place and
 * the sun. Nothing in one is lit by the sun or takes the shadow of anything
 * over it; it is lit by its own lamps and a dim ambient (render/city/cover).
 *
 * Found, not guessed, by looking at everything under a roof in the city:
 * - the road tunnel's covered stretch (#671), portal to portal, wall to wall,
 *   road to ceiling. Its mouths' ramps are open to the sky and stay sunlit.
 * - Not the street under the highway's deck or a footbridge: those are the
 *   city's shadow casters (render/city/shadowHull), so the street there is
 *   already in their shadow, not under a roof the light ignores.
 * - Not the spare's bay (#451) or the Destroid's hatch (#1030): a dark plate on
 *   the street with no shaft drawn under it, nothing lit down there.
 * - Not the building interiors: their own unshadowed material, lit as by day (#217).
 * - Not the depots' bunkers (#1074): each room is an interior, drawn and lit
 *   as a building's inside is, never with the street's maps or contact field,
 *   so nothing over it reaches in. Covering them here would darken the pilot
 *   and the pickups in a room whose walls stay lit as by day.
 * A new covered space drawn with the street's material adds its box here.
 *
 * Engine-free: the boxes are tested in node and handed to the shaders as is.
 */
import type { CityLayout } from './layout';
import { TUNNEL, type Tunnel } from './tunnel';

/** An axis-aligned box, metres: points strictly inside it are covered. */
export interface Covered {
	readonly min: readonly [number, number, number];
	readonly max: readonly [number, number, number];
}

/** The most covered spaces a shader takes (render/city/cover's COVERS). */
export const MAX_COVERED = 4;

/**
 * Metres the box reaches past the surfaces it stands for: under the road and
 * out through the walls, so they are inside it, and down from the ceiling
 * past its lamps. Never past the portal along x: the lintel's face there
 * looks out at the sun.
 */
const PAD = 0.5;

/** The tunnel's covered stretch: road to ceiling, wall to wall, portal to portal. */
export function tunnelCovered(t: Tunnel): Covered {
	const [w, e] = t.mouths;
	return {
		min: [w.portal, t.road - PAD, t.z0 - PAD],
		// Up to just under the street's slab: its top, the street, is in the sun.
		max: [e.portal, -TUNNEL.roof + PAD, t.z1 + PAD]
	};
}

/** Every covered space in the city. */
export function coveredSpaces(layout: CityLayout): Covered[] {
	const out: Covered[] = [];
	if (layout.tunnel) out.push(tunnelCovered(layout.tunnel));
	return out.slice(0, MAX_COVERED);
}

const inside = (c: Covered, x: number, y: number, z: number) =>
	x > c.min[0] && x < c.max[0] && y > c.min[1] && y < c.max[1] && z > c.min[2] && z < c.max[2];

/** Is the point under a roof? The shaders' `covered()`, in node. */
export function isCovered(spaces: readonly Covered[], x: number, y: number, z: number): boolean {
	return spaces.some((c) => inside(c, x, y, z));
}

/**
 * How far under cover the point is, 0 outside to 1 at least `ramp` metres in
 * from every open end: the PBR lights (the fighter, the foes) fade with it, so
 * a craft flying in through a mouth dims over a few lengths, not in a frame.
 * The ends are the box's x faces, where the tunnel opens to its ramps.
 */
export function coverDepth(
	spaces: readonly Covered[],
	x: number,
	y: number,
	z: number,
	ramp: number
): number {
	let best = 0;
	for (const c of spaces) {
		if (!inside(c, x, y, z)) continue;
		const d = Math.min(x - c.min[0], c.max[0] - x);
		best = Math.max(best, ramp > 0 ? Math.min(1, d / ramp) : 1);
	}
	return best;
}
