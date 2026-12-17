/**
 * Each player's own U.N. Spacy hangar, in the relay phases (#1771). Stub: the
 * view rule lands in the next commit.
 */
import type { PilotPlace, PlaceWorld } from '../../place/place';
import type { PlayerAt } from '../radarMark';
import type { RemotePlayer } from './client';

/** What this page knows of the hangar: the place lookup's world, and where its own player is. */
export interface HangarSight {
	readonly world: PlaceWorld | null | undefined;
	readonly mine: PilotPlace | null | undefined;
}

interface XYZ {
	readonly x: number;
	readonly y: number;
	readonly z: number;
}

/** Whether a remote body at `at` is down in a hangar, as the street sees it. */
export function belowInHangar(world: PlaceWorld | null | undefined, at: XYZ): boolean {
	void world;
	void at;
	return false;
}

/** The other seats this page draws. */
export function seenRemotes(_sight: HangarSight, remotes: readonly RemotePlayer[]): RemotePlayer[] {
	return [...remotes];
}

/** The other seats on this page's radar. */
export function remotesOnRadar(
	_world: PlaceWorld | null | undefined,
	remotes: readonly RemotePlayer[]
): PlayerAt[] {
	return remotes.map((r) => ({
		id: r.id,
		colour: r.colour,
		x: r.pose.x,
		y: r.pose.y,
		z: r.pose.z
	}));
}
