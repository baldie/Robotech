/**
 * Each player's own U.N. Spacy hangar, in the relay phases (#1771). Every page
 * runs its own run, so each player already has their own lift (`run.spacy`);
 * what the pages share is the view, and the hangar is private both ways:
 *
 * - A remote body down in a hangar (the shaft under the street, or the hall
 *   between its floor and its ceiling) is not drawn. Each body on its own: a
 *   pilot on foot, and the craft they left parked (#1737), so a pilot below
 *   whose craft stands in the street leaves the craft drawn, and a pilot on
 *   the street whose craft is down on the deck is drawn alone.
 * - A page whose own player is down in their hangar (core/place: from the
 *   moment their deck leaves the street until it is back) draws nobody.
 * - The radar keeps a ring for a player below, pinned at the lift, so a friend
 *   knows where they went; their true position is not shown.
 *
 * All from position, through the one place lookup (core/place `placeAt`,
 * #1763): no new message. A remote body is judged as the street sees it, the
 * deck up (their deck's state is not on the wire), so a machine riding down is
 * drawn until it has sunk into the shut doors. Render only reads these.
 */
import { hangarOf } from '../../city/spacyHangar';
import { placeAt, type PilotPlace, type PlaceWorld } from '../../place/place';
import type { PlayerAt } from '../radarMark';
import type { RemotePlayer } from './client';
import type { Pose } from './messages';
import { withoutParked } from './parked';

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

/** The hangar a remote body at `at` is down in, as the street sees it (#1771: any depot's), or undefined. */
function hangarBelow(world: PlaceWorld | null | undefined, at: XYZ) {
	if (!world?.hangars.length) return undefined;
	const place = placeAt(world, at);
	return place.kind === 'hangar' ? hangarOf(world.hangars, place.building) : undefined;
}

/** Whether a remote body at `at` is down in a hangar, as the street sees it. */
export function belowInHangar(world: PlaceWorld | null | undefined, at: XYZ): boolean {
	return !!hangarBelow(world, at);
}

/**
 * The seat as the street sees it: whole, without the body or the parked craft
 * that is below, or null with nothing left to draw.
 */
function streetSide(world: PlaceWorld | null | undefined, r: RemotePlayer): RemotePlayer | null {
	const { pose } = r;
	const bodyBelow = belowInHangar(world, pose);
	if (pose.body === 'craft') return bodyBelow ? null : r;
	const parked = pose.parked;
	const parkedBelow = !!parked && belowInHangar(world, parked);
	if (!bodyBelow) return parkedBelow ? { ...r, pose: withoutParked(pose) } : r;
	if (!parked || parkedBelow) return null;
	// The pilot below, the craft left in the street: drawn where it stands, empty.
	const craft: Pose = { tick: pose.tick, body: 'craft', ...parked };
	return { ...r, pose: craft };
}

/** The other seats this page draws. */
export function seenRemotes(sight: HangarSight, remotes: readonly RemotePlayer[]): RemotePlayer[] {
	if (sight.mine?.kind === 'hangar') return [];
	const out: RemotePlayer[] = [];
	for (const r of remotes) {
		const seen = streetSide(sight.world, r);
		if (seen) out.push(seen);
	}
	return out;
}

/** The other seats on this page's radar: where each body is, or the lift of the hangar they are below in. */
export function remotesOnRadar(
	world: PlaceWorld | null | undefined,
	remotes: readonly RemotePlayer[]
): PlayerAt[] {
	return remotes.map((r) => {
		const h = hangarBelow(world, r.pose);
		const at = h ? { x: h.at.x, y: h.ground, z: h.at.z } : r.pose;
		return { id: r.id, name: r.name, colour: r.colour, x: at.x, y: at.y, z: at.z };
	});
}
