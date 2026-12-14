import type { GroundSteer } from './strafe';

/** Body-local signed rotation commands, plus a retained throttle fraction in [0, 1]. */
export interface InputIntent {
	pitch: number;
	yaw: number;
	roll: number;
	throttle: number;
	boost: boolean;
	/** Slipstream (#267): the share of target speed gained in the wake. Absent: none. */
	speedBonus?: number;
	/**
	 * The ground modes' turn and strafe (#657, core/input/strafe): Guardian and
	 * Battloid read this instead of the yaw and the roll. Absent (`?strafe=off`):
	 * the yaw and the roll both turn them, as before.
	 */
	ground?: GroundSteer;
	/**
	 * Battloid's thruster hop (#705, core/guardian/hop): the jump's press this
	 * step, consumed by the run. Absent reads as none.
	 */
	hop?: boolean;
	/**
	 * Battloid's crouch (#1108, core/guardian/cover): held this step, as on
	 * foot (#416): C, the pad's left stick pressed in, the thumb's Crouch
	 * button. Absent reads as not held.
	 */
	crouch?: boolean;
}

/** What the player is flying with: it picks the prompts and the HUD's reticle. */
export type InputDevice = 'mouse' | 'gamepad' | 'touch';
