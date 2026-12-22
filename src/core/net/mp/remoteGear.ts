/** Another player's landing gear from their drawn poses (#2501): a stub, as modelled (legs out, doors shut). */
import type { GearState } from '../../gear/gear';
import type { Vec3 } from '../../math';
import type { ParkedCraft, Pose } from './messages';

/** Clearance (m) from a point down to the surface under it: Infinity with none. */
export type HeightOver = (p: Vec3) => number;

export interface RemoteGear {
	/** The gear at the drawn pose `pose` of their craft, `height` being this page's surfaces. */
	step(pose: Pose, height: HeightOver): GearState;
}

const AS_MODELLED: GearState = { down: true, extension: 0 };

export function createRemoteGear(): RemoteGear {
	return { step: () => AS_MODELLED };
}

export function parkedGear(
	_craft: Pick<ParkedCraft, 'form' | 'progress' | 'stand'>
): GearState {
	return AS_MODELLED;
}
