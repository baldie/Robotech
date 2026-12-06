/** Body-local signed rotation commands, plus a retained throttle fraction in [0, 1]. */
export interface InputIntent {
	pitch: number;
	yaw: number;
	roll: number;
	throttle: number;
	boost: boolean;
}

/** What the player is flying with: it picks the prompts and the HUD's reticle. */
export type InputDevice = 'mouse' | 'gamepad' | 'touch';
