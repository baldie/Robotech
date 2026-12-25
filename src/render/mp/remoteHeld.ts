/**
 * What the other pilots hold (#3037): the repair kit, Minmei's disc or the
 * targeting beacon in each one's right fist, where this page would hang it from
 * its own pilot's (core/depot/carry). Render only reads.
 */
import type { RemotePlayer } from '../../core/net/mp/client';
import type { ItemRef } from '../../core/city/kits';
import type { Vec3 } from '../../core/math';

/** An item in a fist: its foot, and its turns (about its own y, then its own x, then the yaw). */
export interface HeldShown {
	readonly item: ItemRef;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly yaw: number;
	readonly scale: number;
	readonly spin?: number;
	readonly tip?: number;
}

/** What `remotes` hold, each from the fist `gripOf` its seat; nothing for a pilot not drawn. */
export function heldShown(
	_remotes: readonly RemotePlayer[],
	_gripOf: (seat: number) => Vec3 | null
): HeldShown[] {
	return [];
}
