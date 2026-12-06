/**
 * Touch flight with nothing drawn on screen (#76). Two schemes, chosen by
 * `?touch=` until David answers the decision card:
 *
 * - **drag** (default): an invisible relative stick. The first finger steers by
 *   its offset from where it landed; a second finger is a throttle lever, up
 *   for faster, down for slower, and pushed past the gate it boosts.
 * - **tilt**: hold the phone like a yoke. Attitude relative to the one captured
 *   at launch steers; one finger held boosts, two fingers brake, and the
 *   throttle eases back to cruise when they lift. With no orientation reading
 *   (no sensor, permission refused) it steers like drag instead.
 *
 * Engine-free: the DOM wiring is `src/render/devices/flightInput.ts`.
 */

export type TouchScheme = 'tilt' | 'drag';

export function touchScheme(search: string): TouchScheme {
	return new URLSearchParams(search).get('touch') === 'tilt' ? 'tilt' : 'drag';
}

export interface TouchTuning {
	/** Fraction of the drag radius that reads as centred. */
	dragDeadzone: number;
	/** Lever travel, in drag radii, at which the second finger boosts. */
	boostGate: number;
	/** Tilt within this many degrees of the launch attitude reads as centred. */
	tiltDeadzoneDeg: number;
	/** Bank, in degrees from the launch attitude, for a full turn. */
	bankFullDeg: number;
	/** Pitch, in degrees from the launch attitude, for full pitch. */
	pitchFullDeg: number;
	/** How fast the tilt throttle returns to cruise, per unit of throttle error. */
	cruiseReturn: number;
	/** The drag radius as a fraction of the screen's short side. */
	radiusFraction: number;
}

export const defaultTouchTuning: TouchTuning = {
	dragDeadzone: 0.1,
	boostGate: 1.5,
	tiltDeadzoneDeg: 3,
	bankFullDeg: 25,
	pitchFullDeg: 20,
	cruiseReturn: 4,
	radiusFraction: 0.15
};

/** DeviceOrientationEvent's beta and gamma, in degrees. */
export interface Attitude {
	beta: number;
	gamma: number;
}

/** Screen-relative attitude, radians: pitch about the screen's x axis, bank about its up axis. */
export interface ScreenAttitude {
	pitch: number;
	bank: number;
}

const deg = Math.PI / 180;
const clamp = (value: number) => Math.max(-1, Math.min(1, value));

/** A dead-zoned, rescaled and clamped axis. Exactly 0 inside the deadzone. */
function axis(value: number, deadzone: number, full: number) {
	const size = Math.abs(value);
	if (size <= deadzone) return 0;
	return clamp((Math.sign(value) * (size - deadzone)) / (full - deadzone));
}

/**
 * Where "up" points in the screen's frame, as pitch and bank. Built from the
 * gravity vector rather than raw beta/gamma so it holds in any grip, flat or
 * upright, and in landscape. `screenAngle` is `screen.orientation.angle`: 90
 * means the device is turned counter-clockwise, its top at the screen's left.
 */
export function screenAttitude({ beta, gamma }: Attitude, screenAngle: number): ScreenAttitude {
	const b = beta * deg,
		g = gamma * deg,
		a = screenAngle * deg;
	// World up in device coordinates, for the W3C Z-X'-Y'' Euler order.
	const ux = -Math.sin(g) * Math.cos(b);
	const uy = Math.sin(b);
	const uz = Math.cos(g) * Math.cos(b);
	const sx = ux * Math.cos(a) - uy * Math.sin(a);
	const sy = ux * Math.sin(a) + uy * Math.cos(a);
	return { pitch: Math.atan2(sy, uz), bank: Math.asin(Math.max(-1, Math.min(1, -sx))) };
}

function wrap(angle: number) {
	return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/**
 * The stick a tilt gives, relative to the attitude captured at launch. Pull the
 * top edge toward you for nose up; lower the right edge to turn right. The
 * turn is yaw, as the mouse's is, so tilt and mouse fly the same craft.
 */
export function tiltStick(
	current: ScreenAttitude,
	reference: ScreenAttitude,
	tuning: TouchTuning
): { pitch: number; yaw: number } {
	const dz = tuning.tiltDeadzoneDeg * deg;
	return {
		pitch: axis(wrap(current.pitch - reference.pitch), dz, tuning.pitchFullDeg * deg),
		yaw: axis(wrap(current.bank - reference.bank), dz, tuning.bankFullDeg * deg)
	};
}

/** A finger's offset, in CSS pixels, from where it touched down. */
export interface Finger {
	dx: number;
	dy: number;
	/**
	 * The drag scheme's job for this finger, fixed when it lands. Without it the
	 * first finger steers and the second is the lever; with it, lifting the
	 * steering thumb leaves the lever a lever rather than promoting it to the
	 * stick, which read its boost offset as full nose-up (#82 review).
	 */
	role?: 'steer' | 'lever' | 'extra';
}

export interface TouchInput {
	scheme: TouchScheme;
	/** Fingers on the canvas, in the order they landed. */
	fingers: readonly Finger[];
	/** Drag offset, in CSS pixels, for a full stick. */
	radius: number;
	/** The tilt stick, or null if no orientation reading is usable. */
	tilt: { pitch: number; yaw: number } | null;
	/** The current retained throttle, for the tilt scheme's return to cruise. */
	throttle: number;
}

export interface TouchCommands {
	pitch: number;
	yaw: number;
	roll: number;
	throttleRate: number;
	boost: boolean;
}

export function touchCommands(input: TouchInput, tuning: TouchTuning): TouchCommands {
	const { fingers, radius } = input;
	if (input.scheme === 'tilt' && input.tilt) {
		const brake = fingers.length >= 2;
		return {
			pitch: input.tilt.pitch,
			yaw: input.tilt.yaw,
			roll: 0,
			boost: fingers.length === 1,
			throttleRate: brake ? -1 : clamp((0.5 - input.throttle) * tuning.cruiseReturn)
		};
	}
	const roled = fingers.some((f) => f.role !== undefined);
	const steer = roled ? fingers.find((f) => f.role === 'steer') : fingers[0];
	const lever = roled ? fingers.find((f) => f.role === 'lever') : fingers[1];
	const travel = lever ? -lever.dy / radius : 0;
	return {
		pitch: steer ? axis(-steer.dy / radius, tuning.dragDeadzone, 1) : 0,
		yaw: steer ? axis(steer.dx / radius, tuning.dragDeadzone, 1) : 0,
		roll: 0,
		throttleRate: axis(travel, tuning.dragDeadzone, 1),
		boost: travel >= tuning.boostGate
	};
}
