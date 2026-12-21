// The pilots the pilot's own map draws (#935, #2344): the local pilot on foot
// and every other player's pilot standing near them, in one square fitted
// round them all. A remote pilot left to the cascades cast a smudge (a
// cascade texel is 7 cm, its bias 25 cm: the legs' shadow fell under it);
// in this map it casts a body, as the local pilot does. Engine-free, so a
// test runs it on plain records.
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { PilotCaster, RemoteCaster } from '../casters';

/** How far (m) from the first pilot another may stand and share its map. */
export const PILOT_GROUP_REACH = 4;

/** The pilots this frame's pilot map draws, and the square that holds them. */
export interface PilotGroup {
	/** The first is the local pilot when on foot, else the remote pilot nearest the focus. */
	readonly members: readonly PilotCaster[];
	/** The square's centre: the middle of the members' feet, raised to a pilot's middle. */
	readonly center: readonly [number, number, number];
	/** Half the square's side (m): a pilot's map, widened to hold them all. */
	readonly half: number;
	/** Every member's meshes: the cascades leave them out while this map draws them. */
	readonly meshes: ReadonlySet<AbstractMesh>;
	/** Changes whenever any member's pose does, for the map's redraw check. */
	readonly pose: number;
}

export function pilotGroup(
	_local: PilotCaster | null,
	_remotes: Iterable<RemoteCaster>,
	_focus: { readonly x: number; readonly y: number; readonly z: number }
): PilotGroup | null {
	void [_local, _remotes, _focus];
	return null;
}
