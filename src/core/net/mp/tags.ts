/**
 * Name tags' final behaviour (multiplayer phase 3, slice 3, #2241; spec
 * section 7.3): how a tag looks by its distance, and whose tags show at all.
 * View rules only: render reads them, and nothing here touches the step.
 */
import type { RemotePlayer } from './client';
import type { HangarSight } from './hangarView';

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

/** STUB (#2241, test first). */
export function tagFade(_distance: number): TagFade {
	return { name: 1, scale: 1, pip: false };
}

/** Where a body is, for tags: the shared world, or a hangar (an instance of one). */
export type Zone = 'world' | 'hangar';

/** STUB (#2241, test first). */
export function sharesZone(_mine: Zone, _theirs: Zone): boolean {
	return true;
}

/** STUB (#2241, test first). */
export function taggedRemotes(
	_sight: HangarSight,
	remotes: readonly RemotePlayer[]
): RemotePlayer[] {
	return [...remotes];
}
