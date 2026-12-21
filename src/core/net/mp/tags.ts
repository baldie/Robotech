/**
 * Name tags' final behaviour (multiplayer phase 3, slice 3, #2241; spec
 * section 7.3): how a tag looks by its distance, and whose tags show at all.
 * View rules only: render reads them, and nothing here touches the step.
 */
import type { RemotePlayer } from './client';
import { belowInHangar, type HangarSight } from './hangarView';

/** Out to here a tag is its full size on screen. */
export const TAG_FULL_M = 150;
/** By here it has faded to a small pip, the name gone. */
export const TAG_PIP_M = 600;
/** The pip's size against the full tag's dot. */
export const PIP_SCALE = 0.6;

/** A tag at some distance: the name's opacity, the tag's size, and whether only the pip is left. */
export interface TagFade {
	readonly name: number;
	readonly scale: number;
	readonly pip: boolean;
}

const NEAR: TagFade = { name: 1, scale: 1, pip: false };
const PIP: TagFade = { name: 0, scale: PIP_SCALE, pip: true };

/**
 * A tag `distance` metres from the eye: whole out to `TAG_FULL_M`, then the
 * name fading and the tag shrinking, evenly, to the pip at `TAG_PIP_M`.
 */
export function tagFade(distance: number): TagFade {
	if (!(distance > TAG_FULL_M)) return NEAR;
	if (distance >= TAG_PIP_M) return PIP;
	const t = (distance - TAG_FULL_M) / (TAG_PIP_M - TAG_FULL_M);
	return { name: 1 - t, scale: 1 - t * (1 - PIP_SCALE), pip: false };
}

/**
 * Where a body is, for tags: the shared world, or a hangar, which is an
 * instance of one (#1771). Phase 7 adds its zones (space, the city) here.
 */
export type Zone = 'world' | 'hangar';

/**
 * Whether a body in `theirs` is in this page's place, seen from `mine`: the
 * one rule for whose tag shows. A hangar is nobody else's, so it is never
 * shared either way; every other zone is shared by everyone in it.
 */
export function sharesZone(mine: Zone, theirs: Zone): boolean {
	return mine !== 'hangar' && mine === theirs;
}

/** This page's zone, from where its own player is (core/place). */
function myZone(sight: HangarSight): Zone {
	return sight.mine?.kind === 'hangar' ? 'hangar' : 'world';
}

/**
 * The other seats that get a tag: those whose body (the pilot on foot, or the
 * craft they are in) shares this page's zone. A pilot below whose craft
 * stands in the street has no tag: the craft is still drawn (hangarView), but
 * the tag is the player's, and they are not here. Through walls is fine.
 */
export function taggedRemotes(
	sight: HangarSight,
	remotes: readonly RemotePlayer[]
): RemotePlayer[] {
	const mine = myZone(sight);
	return remotes.filter((r) =>
		sharesZone(mine, belowInHangar(sight.world, r.pose) ? 'hangar' : 'world')
	);
}
