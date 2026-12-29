/**
 * Airborne sideways leg pose (#3657): while strafing in the air, the Battloid
 * extends the trailing leg diagonally out to the side and keeps the leading leg
 * closer under the torso with a bent knee, mirrored for the opposite direction.
 *
 * View only: main.ts (and render/mp/remoteStrafe for other players) reads the
 * sideways speed and airborne state, eases the amount in [-1, 1] (+ right,
 * - left) on the sim clock, and render/transform poses the legs on top of the
 * clip. Aiming and movement controls do not change.
 */
import type { ModeState } from '../core/guardian/mode';
import { approach, smoothstep } from '../core/math';

/** How fast sideways motion (m/s) maps to full pose, and how fast it eases (s). Taste guesses (silhouettes). */
export const BATTLOID_STRAFE = {
	/** Below this sideways speed (m/s) the legs stay neutral. */
	dead: 0.5,
	/** At this sideways speed (m/s) the asymmetric pose reaches full strength. */
	full: 6.5,
	/** Easing time constant (s) blending in, reversing, and relaxing in the air. */
	ease: 0.09,
	/** Easing time constant (s) returning to neutral once grounded. */
	land: 0.07
} as const;

/** Target strafe pose in [-1, 1] (+ right, - left) for sideways speed `side` (m/s) while `airborne`. */
export function airStrafeTarget(side: number, airborne: boolean): number {
	if (!airborne || !Number.isFinite(side)) return 0;
	const mag = smoothstep(BATTLOID_STRAFE.dead, BATTLOID_STRAFE.full, Math.abs(side));
	return mag === 0 ? 0 : Math.sign(side) * mag;
}

/** Whether `mode` is an airborne Battloid free to show the sideways leg pose. */
export function battloidAirStrafeTarget(mode: ModeState | null): number {
	if (!mode || mode.grounded || mode.stand <= 0 || (mode.crouch ?? 0) > 0) return 0;
	return airStrafeTarget(mode.side ?? 0, true);
}

/** Eases the airborne strafe amount in [-1, 1] toward `target` over `dtMs`, snapping to 0 once settled. */
export function stepAirStrafe(
	current: number,
	target: number,
	dtMs: number,
	landed = false
): number {
	if (dtMs <= 0) return current;
	const next = approach(
		current,
		target,
		dtMs,
		landed ? BATTLOID_STRAFE.land : BATTLOID_STRAFE.ease
	);
	return target === 0 && Math.abs(next) < 1e-3 ? 0 : next;
}
