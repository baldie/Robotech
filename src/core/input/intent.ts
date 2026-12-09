/** Body-local signed rotation commands, plus a retained throttle fraction in [0, 1]. */
export interface InputIntent {
	pitch: number;
	yaw: number;
	roll: number;
	throttle: number;
	boost: boolean;
	/** Slipstream (#267): the share of target speed gained in the wake. Absent: none. */
	speedBonus?: number;
}

/** What the player is flying with: it picks the prompts and the HUD's reticle. */
export type InputDevice = 'mouse' | 'gamepad' | 'touch';
