/**
 * Where the spare Veritech's mark sits (#2335). The spare waits on its
 * hangar's lowered deck (#1774), down the shaft under the street, so marking
 * the machine itself put the icon at the pilot's feet from across the road.
 * From the street the mark sits over the depot that serves it, just above its
 * blast door, the way in on foot; once the pilot is below the street (the
 * depot's room, the passage, the hall) it goes back to the machine.
 *
 * Render only reads: plain geometry from the layout and the hangar's plan.
 */
import type { Vec3 } from '../../core/math';
import type { Bunker } from '../../core/city/bunker';
import type { SpacyHangar } from '../../core/city/spacyHangar';

/** How far over the blockhouse's roof the mark floats. */
export const OVER_DEPOT = 2;
/** Over a depot with no blockhouse (`?depot=shed`): this high over the lift's door. */
export const OVER_DOOR = 6;
/** The pilot counts as below the street this far under its level. */
const BELOW = 1;

/**
 * The point to mark for the spare: `craft` when it is not in a hangar, or the
 * pilot is down in it; otherwise the depot's street front.
 */
export function spareAnchor(
	craft: Vec3,
	deck: number | undefined,
	hangars: readonly SpacyHangar[] | null | undefined,
	bunkerOf: (building: number) => Bunker | undefined,
	pilot: Vec3 | null
): Vec3 {
	const h = deck === undefined ? undefined : hangars?.[deck];
	if (!h) return craft;
	if (pilot && pilot.y < h.ground - BELOW) return craft;
	const b = bunkerOf(h.building);
	if (!b) return { x: h.at.x, y: h.ground + OVER_DOOR, z: h.at.z };
	return {
		x: (b.door.a[0] + b.door.b[0]) / 2,
		y: b.top + OVER_DEPOT,
		z: (b.door.a[1] + b.door.b[1]) / 2
	};
}
