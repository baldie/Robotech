/**
 * Name tags over other players (#1556, spec section 7.3): the HUD layer, not
 * the scene, set only as text. `placeTag` is where a tag goes; the element
 * follows it.
 */
import type { Projected } from '../../ui/hud/targetMarker';

/** Where a tag sits on the screen (CSS percentages), or null when its point is behind or off screen. */
export function placeTag(at: Projected): { left: string; top: string } | null {
	// Stub (#1556, test first).
	void at;
	return null;
}
