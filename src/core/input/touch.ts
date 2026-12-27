/**
 * Touch flight with nothing drawn on screen (#76). Two schemes: tilt by default
 * on phones and tablets (#182, Decisions/0012), drag otherwise. The settings menu switches
 * them and `?touch=tilt|drag` forces one (prefs.ts):
 *
 * - **drag**: split screen (#2054, the only layout since #2253), two invisible
 *   relative sticks. A finger on the left half moves (in Fighter it rolls and
 *   is the throttle, pushed past the gate it boosts); one on the right half
 *   aims, by its offset from where it landed.
 * - **tilt**: hold the phone or tablet like a yoke. Attitude relative to the
 *   centre taken at handover steers; one finger held boosts, two fingers
 *   brake, and the throttle eases back to cruise when they lift. Waiting for
 *   its first reading it holds level; once motion is refused or the sensor is
 *   silent, it steers like drag instead. The one finger also rolls by how far
 *   it has slid sideways (#2845; `?slideroll=off`, a kill switch).
 *
 * Tilt steers the fighter only (#931, David: "phone tilt controls only for
 * fighter mode of veritech. not battroid or guardian"). In Guardian and
 * Battloid the fingers steer as drag does, tilt or not (`formScheme`), and the
 * hand-over between them re-anchors the fingers and re-centres tilt
 * (`tiltHandover`). `?tiltall=on`, a kill switch, brings back tilt everywhere.
 *
 * Engine-free: the DOM wiring is `src/render/devices/flightInput.ts`.
 */
import { clamp } from '../math';
import { touchGround, type GroundSteer } from './strafe';

export type TouchScheme = 'tilt' | 'drag';

/** `?tiltall=on` (#931): tilt steers in every form, as before. Otherwise only in Fighter. */
export function pickTiltAll(search: string): boolean {
	const raw = new URLSearchParams(search).get('tiltall')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/**
 * `?slideroll=off` (#2845, standard since #3289): `view`, the kill switch: tilt
 * never rolls. Otherwise, in Fighter, steering by tilt, one finger slid sideways rolls.
 */
export function pickSlideRoll(search: string): boolean {
	const raw = new URLSearchParams(search).get('slideroll')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Assigns a landing finger's role in the machine (Fighter, Guardian, Battloid),
 * split screen (#2054): the left half claims `left` if free, the right half
 * claims `right` if free, otherwise `extra`.
 */
export function touchFingerRole(left: boolean, taken: ReadonlySet<string>): Finger['role'] {
	if (left) return taken.has('left') ? 'extra' : 'left';
	return taken.has('right') ? 'extra' : 'right';
}

/**
 * The scheme the fingers and the phone steer by in this form (#931): the
 * chosen one in Fighter, drag in Guardian and Battloid, unless `tiltAll`.
 * `fighter` is the Veritech in Fighter (no Guardian at all counts as Fighter).
 */
export function formScheme(scheme: TouchScheme, fighter: boolean, tiltAll: boolean): TouchScheme {
	return scheme === 'tilt' && !fighter && !tiltAll ? 'drag' : scheme;
}

/**
 * What a change of form does to touch (#931). When the scheme in force flips,
 * the fingers already down are re-anchored where they are, so a finger held to
 * boost under tilt does not read as a drag the moment Guardian takes it, and
 * a drag does not linger as a boost. Tilt coming back re-centres on how the
 * phone is held now, so it resumes level rather than lurching.
 */
export function tiltHandover(
	before: TouchScheme,
	after: TouchScheme
): { reanchor: boolean; recentre: boolean } {
	const changed = before !== after;
	return { reanchor: changed, recentre: changed && after === 'tilt' };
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
	/**
	 * Tilt's roll (#2845): a slide shorter than this, in drag radii, does
	 * nothing. Far wider than drag's, as the finger is usually resting on boost.
	 */
	slideDeadzone: number;
	/** The slide, in drag radii, for a full roll. */
	slideFull: number;
	/** A finger past the dead zone within this long of landing came to roll, not to boost, ms. */
	quickSlideMs: number;
}

export const defaultTouchTuning: TouchTuning = {
	dragDeadzone: 0.1,
	boostGate: 1.5,
	tiltDeadzoneDeg: 3,
	bankFullDeg: 25,
	pitchFullDeg: 20,
	cruiseReturn: 4,
	radiusFraction: 0.15,
	slideDeadzone: 0.45,
	slideFull: 1.4,
	quickSlideMs: 300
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

/** A dead-zoned, rescaled and clamped axis. Exactly 0 inside the deadzone. */
function axis(value: number, deadzone: number, full: number) {
	const size = Math.abs(value);
	if (size <= deadzone) return 0;
	return clamp((Math.sign(value) * (size - deadzone)) / (full - deadzone), -1, 1);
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
	return { pitch: Math.atan2(sy, uz), bank: Math.asin(clamp(-sx, -1, 1)) };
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
	 * The finger's job, fixed when it lands (#2054): `left` (left half:
	 * move/throttle), `right` (right half: aim/turn), `extra`.
	 */
	role: 'left' | 'right' | 'extra';
	/** It slid sideways as it landed (#2845, `isQuickSlide`): until it lifts it rolls and never boosts. */
	quick?: boolean;
}

/**
 * Whether a finger that landed `heldMs` ago has slid sideways straight away
 * (#2845): it came to roll, so the boost it began on landing stops.
 */
export function isQuickSlide(
	dx: number,
	heldMs: number,
	radius: number,
	tuning: TouchTuning
): boolean {
	return heldMs <= tuning.quickSlideMs && Math.abs(dx) / radius > tuning.slideDeadzone;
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
	/** True in Fighter, false in Guardian and Battloid (#2054). */
	fighter?: boolean;
	/** Steering by tilt in Fighter, one finger slid sideways rolls (#2845, `pickSlideRoll`). Absent, it does not. */
	slideRoll?: boolean;
}

export interface TouchCommands {
	pitch: number;
	yaw: number;
	roll: number;
	throttleRate: number;
	boost: boolean;
	/**
	 * Aim pitch for the reticle (-1..1, up positive) when different from `pitch`
	 * (#2054: in Guardian/Battloid split-screen, `pitch` is left-stick drive and
	 * `aimPitch` is right-stick aim).
	 */
	aimPitch?: number;
	/**
	 * The same fingers in Guardian and Battloid (#657, core/input/strafe): the
	 * left finger's sideways strafes and the right's turns; tilt, the bank turns.
	 */
	ground: GroundSteer;
}

/**
 * Where the touch stick puts the reticle (-1..1 each way, y down): the stick's
 * deflection, nose up drawn up. The play area then holds it (core/gun/reticleDepth).
 */
export function touchReticle(c: { yaw: number; pitch: number; aimPitch?: number }): {
	x: number;
	y: number;
} {
	const p = c.aimPitch ?? c.pitch;
	return { x: c.yaw, y: p === 0 ? 0 : -p };
}

export function touchCommands(input: TouchInput, tuning: TouchTuning): TouchCommands {
	const { fingers, radius } = input;
	if (input.scheme === 'tilt' && input.tilt) {
		const brake = fingers.length >= 2;
		// The one finger down, where its slide rolls (#2845): Fighter only, and never while braking.
		const slider =
			input.slideRoll && (input.fighter ?? true) && fingers.length === 1 ? fingers[0]! : null;
		return {
			pitch: input.tilt.pitch,
			yaw: input.tilt.yaw,
			roll: slider ? axis(slider.dx / radius, tuning.slideDeadzone, tuning.slideFull) : 0,
			boost: fingers.length === 1 && !slider?.quick,
			throttleRate: brake ? -1 : clamp((0.5 - input.throttle) * tuning.cruiseReturn, -1, 1),
			ground: touchGround({ tilt: true, steerX: input.tilt.yaw, leverX: 0 })
		};
	}
	const left = fingers.find((f) => f.role === 'left');
	const right = fingers.find((f) => f.role === 'right');
	const leftX = left ? axis(left.dx / radius, tuning.dragDeadzone, 1) : 0;
	const leftUp = left ? -left.dy / radius : 0;
	const rightX = right ? axis(right.dx / radius, tuning.dragDeadzone, 1) : 0;
	const rightUp = right ? axis(-right.dy / radius, tuning.dragDeadzone, 1) : 0;
	const boost = leftUp >= tuning.boostGate;
	if (input.fighter ?? true) {
		return {
			pitch: rightUp,
			yaw: rightX,
			roll: leftX,
			throttleRate: axis(leftUp, tuning.dragDeadzone, 1),
			boost,
			ground: touchGround({ tilt: false, steerX: leftX, leverX: rightX })
		};
	}
	const drivePitch = left ? axis(left.dy / radius, tuning.dragDeadzone, 1) : 0;
	return {
		pitch: drivePitch,
		yaw: rightX,
		roll: 0,
		throttleRate: 0,
		boost,
		aimPitch: rightUp,
		ground: touchGround({ tilt: false, steerX: leftX, leverX: rightX })
	};
}
