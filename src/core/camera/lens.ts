/**
 * How near the lens draws (m), by whose eye it is (#4331): the one place that
 * says so. Worked out from the frame as it is, never put back to what it was:
 * the Earth opening's close shot of the engine used to end by putting back the
 * machine's 2.5 m with the player on foot, and the ground, the plants, the
 * walls and the pilot within that were cut away for the rest of the run.
 * Engine-free; main.ts hands it to the camera.
 */
import { CAMERA_NEAR } from '../sdf1';
import { FOOT_NEAR, HOLD_CLEARANCE } from './hull';

/** `shot`: the near plane a cut asks for (m), null for none; `onFoot`: the pilot is out, walking or driving. */
export const lensNear = (shot: number | null, onFoot: boolean): number =>
	shot ?? (onFoot ? FOOT_NEAR : CAMERA_NEAR);

/** Whether a watched teammate's pose uses on-foot/car camera sizing (near plane and hold clearance). */
export const isFootPose = (
	pose: { readonly body: 'craft' | 'pilot'; readonly car?: unknown } | null | undefined
): boolean => !!pose && (pose.body === 'pilot' || !!pose.car);

/** Hold clearance (m) for the drawn eye: on foot or watching a teammate on foot/in a car, else craft. */
export const holdClearance = (onFoot: boolean): number =>
	onFoot ? HOLD_CLEARANCE.foot : HOLD_CLEARANCE.craft;
