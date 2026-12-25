/**
 * The doors on the way into Macross City high on the end wall (#594,
 * arrival/wall). Shut between waves; open for the fighter's arrival and shut
 * behind it, as the hull's doors shut behind it outside (#200); open again
 * for each wave, once the rumble has warned of it, and shut behind its last
 * foe.
 *
 * Whether they should be open is read off the run as it stands (`doorsWanted`);
 * how far open they are is the view's to ease (`stepDoors`), at the speeds
 * here. A wave's first foe waits behind them for `openMs` (core/waves), so
 * none comes through a door still shut.
 *
 * Engine-free. Taste call (taste:pacing): the times are guesses, not yet seen
 * by David.
 */
import { isDown } from '../combat/damage';
import type { Lead } from '../guide/lead';
import { dot, sub, type Vec3 } from '../math';
import { throughWall, type Arrival, type CeilingBreach } from './arrival';

export const DOORS = {
	/** Shut to open, ms: heavy blast doors, not a shop's shutter. */
	openMs: 1600,
	/** Open to shut, ms. */
	closeMs: 2200,
	/** They stay open until the last through is this far into the hold, metres. */
	clear: 45
} as const;

/** How far past the wall's face, into the hold, a point is. */
const into = (breach: CeilingBreach, p: Vec3) => dot(sub(p, breach.hole), breach.heading);

/**
 * Whether the doors should be open: something is still to come through. The
 * fighter on its way in, any other arriving craft (#2215), or any wave foe
 * still waiting behind them or not yet clear of them. Never for the ceiling's
 * hole, which has none.
 */
export function doorsWanted(
	breach: CeilingBreach,
	arrival: Arrival | null,
	craft: Vec3,
	foes: readonly (Lead | null | undefined)[],
	extraArriving: readonly Vec3[] = []
): boolean {
	if (!throughWall(breach)) return false;
	if (arrival?.phase === 'descent' && into(breach, craft) < DOORS.clear) return true;
	if (extraArriving.some((p) => into(breach, p) < DOORS.clear)) return true;
	return foes.some(
		(foe) =>
			!!foe?.drop &&
			// A raid's foe (#834) comes through its own hole, not the doors.
			foe.drop.hole === undefined &&
			!isDown(foe.health) &&
			(foe.drop.delayMs > 0 || into(breach, foe.position) < DOORS.clear)
	);
}

/** Of `crafts`, those still behind the wall (#3030): other players on their way in, for `doorsWanted`. */
export function outside(breach: CeilingBreach, crafts: readonly Vec3[]): Vec3[] {
	return crafts.filter((p) => into(breach, p) < 0);
}

/** The doors `dtMs` on, from `open` (0 shut, 1 open) toward what is wanted. */
export function stepDoors(open: number, want: boolean, dtMs: number): number {
	return want ? Math.min(1, open + dtMs / DOORS.openMs) : Math.max(0, open - dtMs / DOORS.closeMs);
}

/** Space through the doors (#834, render/arrival/space): standard; `?doorspace=off` brings back the black. */
export function pickDoorSpace(search: string): boolean {
	const raw = new URLSearchParams(search).get('doorspace')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
