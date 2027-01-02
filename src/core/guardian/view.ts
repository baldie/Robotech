/**
 * How Guardian mode (#218) looks and sounds from the chase seat: a street-level
 * camera, and the thuds of its feet. Engine-free; main.ts applies them.
 */
import type { ChaseView } from '../camera/chase';
import { CAMERA_ZOOM, type CameraZoom } from '../camera/zoom';
import type { FlightState } from '../flight/model';
import { aimRay, rayAim, type AimPoint, type Gunner } from '../gun/aim';
import type { Aim } from '../gun/gun';
import { clamp, rotateVector, smoothstep, type Vec3 } from '../math';
import type { GuardianTuning } from './guardian';
import { tiltTarget } from './look';

/**
 * The street seat, relative to the craft along its heading: closer than the
 * flight's chase boom (32 m back, 8 up), so the machine is big in a small
 * street, and aimed down the street past it rather than at its back. Taste call.
 */
export const STREET_SEAT = { back: 22, up: 6.5, aimAhead: 12, aimUp: 2.5, side: 0 } as const;

/**
 * Battloid's seat (#219): over the standing robot's right shoulder, at about
 * its head (the pivot is 11.4 m up, the head about 2.5 m over it), aimed down
 * the street ahead rather than at its back, so the street is at eye level, the
 * buildings tower, and the robot stands to one side of the view, its head and
 * gun arm in silhouette rather than a wall of backpack. The gun pod is in the
 * right hand, so the shoulder is where the gun (#220) will want the eye.
 * Taste call (silhouettes, ship-and-log).
 */
export const BATTLOID_SEAT = { back: 19, up: 3, aimAhead: 30, aimUp: -2, side: 5.5 } as const;

/**
 * First-person eye heights over the pivot in Guardian (cockpit) and Battloid
 * (head/visor) (#3396). Taste guess (pacing, Taste.md).
 */
export const WALKER_FIRST_PERSON = { guardianUp: 1.5, battloidUp: 2.5, aimAhead: 30 } as const;

/**
 * Closest third-person distance behind Guardian and Battloid (m, #3396): stays
 * outside `BODY_FADE.craft`'s fade band so the machine stays solid right up to
 * the first-person switch. Taste guess (pacing, Taste.md).
 */
export const WALKER_MIN_BACK = { guardian: 16.5, battloid: 14.5 } as const;

/**
 * Share of Battloid's horizontal shoulder offset kept at the pull-in anchor
 * (#4579): keeps the over-the-shoulder framing when backed against a building
 * while letting the camera stay further behind when turned against a wall on
 * the right, and keeping the machine in frame on phones. Guardian's anchor
 * height is capped at `SHOULDER_MAX_UP` so pulling in close keeps Guardian in
 * frame rather than looking over its roof.
 */
export const SHOULDER_KEEP = 0.4;
export const SHOULDER_MAX_UP = 4;

const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => ({
	x: a.x + (b.x - a.x) * t,
	y: a.y + (b.y - a.y) * t,
	z: a.z + (b.z - a.z) * t
});

/**
 * The seat at `stand` (0 Guardian .. 1 Battloid), and the eye it puts the
 * camera at; its target tilted `tilt` radians up about the eye (#546).
 * Scales distance with `zoom` and moves into the cockpit/head in first person (#3396).
 */
function seatAt(pose: FlightState, stand: number, tilt = 0, zoom?: CameraZoom) {
	const k = smoothstep(0, 1, stand);
	const fpUp =
		WALKER_FIRST_PERSON.guardianUp +
		(WALKER_FIRST_PERSON.battloidUp - WALKER_FIRST_PERSON.guardianUp) * k;
	const f = rotateVector(pose.orientation, { x: 0, y: 0, z: 1 });
	const flat = Math.hypot(f.x, f.z) || 1;
	const ahead = { x: f.x / flat, y: 0, z: f.z / flat };
	const p = pose.position;
	if (zoom?.firstPerson) {
		const seat = {
			back: 0,
			up: fpUp,
			aimAhead: WALKER_FIRST_PERSON.aimAhead,
			aimUp: fpUp,
			side: 0
		};
		const eye = { x: p.x, y: p.y + fpUp, z: p.z };
		const level = {
			x: p.x + ahead.x * seat.aimAhead,
			y: p.y + fpUp,
			z: p.z + ahead.z * seat.aimAhead
		};
		return { seat, ahead, eye, target: tiltTarget(eye, level, tilt), shoulder: undefined };
	}
	const mix = (key: keyof typeof STREET_SEAT) =>
		STREET_SEAT[key] + (BATTLOID_SEAT[key] - STREET_SEAT[key]) * k;
	const scale = zoom?.scale ?? 1;
	const baseBack = mix('back');
	const minBack =
		WALKER_MIN_BACK.guardian + (WALKER_MIN_BACK.battloid - WALKER_MIN_BACK.guardian) * k;
	const back =
		scale < CAMERA_ZOOM.default
			? minBack +
				((baseBack - minBack) * (scale - CAMERA_ZOOM.min)) / (CAMERA_ZOOM.default - CAMERA_ZOOM.min)
			: baseBack * scale;
	const baseUp = mix('up');
	const seat = {
		back,
		up: fpUp + (baseUp - fpUp) * scale,
		aimAhead: mix('aimAhead'),
		aimUp: mix('aimUp'),
		side: mix('side') * Math.min(1, scale)
	};
	// To the machine's right, as seen from behind it.
	const right = { x: ahead.z, z: -ahead.x };
	const eye = {
		x: p.x - ahead.x * seat.back + right.x * seat.side,
		y: p.y + seat.up,
		z: p.z - ahead.z * seat.back + right.z * seat.side
	};
	const shoulder = {
		x: p.x + right.x * (seat.side * SHOULDER_KEEP),
		y: p.y + Math.min(seat.up, SHOULDER_MAX_UP),
		z: p.z + right.z * (seat.side * SHOULDER_KEEP)
	};
	const level = {
		x: p.x + ahead.x * seat.aimAhead + right.x * seat.side,
		y: p.y + seat.aimUp,
		z: p.z + ahead.z * seat.aimAhead + right.z * seat.side
	};
	return { seat, ahead, eye, target: tiltTarget(eye, level, tilt), shoulder };
}

/**
 * Where the pod's muzzle rides in Guardian and Battloid (#2108), metres in the
 * craft's heading frame: right of the centreline, below the pivot, ahead of it.
 * Measured headless on the `battloid` rig, its gun bone plus 4.2 m along the nose
 * (as FIGHTER_MUZZLE in core/gun): 1.8 m ahead of the barrels as drawn
 * (core/gun/casings MUZZLE_REACH, #4386). Core checks occlusion from here.
 */
export const GUARDIAN_MUZZLE = { right: 1.9, up: -0.8, ahead: 7.0 } as const;
export const BATTLOID_MUZZLE = { right: 3.3, up: -1.3, ahead: 8.5 } as const;

/** The gun pod's muzzle in world space at `stand` (0 Guardian .. 1 Battloid, #2108). */
export function walkerMuzzle(pose: FlightState, stand = 0): Vec3 {
	const k = smoothstep(0, 1, stand);
	const mix = (key: keyof typeof GUARDIAN_MUZZLE) =>
		GUARDIAN_MUZZLE[key] + (BATTLOID_MUZZLE[key] - GUARDIAN_MUZZLE[key]) * k;
	const f = rotateVector(pose.orientation, { x: 0, y: 0, z: 1 });
	const flat = Math.hypot(f.x, f.z) || 1;
	const ahead = { x: f.x / flat, z: f.z / flat };
	const right = { x: ahead.z, z: -ahead.x };
	const p = pose.position;
	const r = mix('right');
	const u = mix('up');
	const a = mix('ahead');
	return {
		x: p.x + ahead.x * a + right.x * r,
		y: p.y + u,
		z: p.z + ahead.z * a + right.z * r
	};
}

/**
 * The gun's line (#220): from the street seat's eye, level, straight down the
 * street ahead, through the middle of the screen. The camera looks a little
 * down at the street, so its own line would put every round into the road a
 * few dozen metres on; the gun's runs level instead, so the player aims by
 * turning, as they walk. With the legs fully down (core/gun gunReady) the
 * seat is all the street's, whatever the chase was doing.
 *
 * With the mouse's aim (#397, core/gun/aim) the line runs instead from the
 * same eye through the reticle, on the street seat's own camera: up, down or
 * to the side of the street. Without one, today's level line.
 *
 * Looking up or down (#546, core/guardian/look) tilts both: the reticle's ray
 * leaves the tilted camera, and the line without one tilts `tilt` off level.
 *
 * Carries `muzzle` and `pivot` (#2108) so `core/gun` clips an eye sitting
 * inside a building box and stops rounds whenever a wall stands between the
 * gun pod and the aim point.
 */
export function gunAim(
	pose: FlightState,
	stand = 0,
	point: AimPoint | null = null,
	tilt = 0,
	zoom?: CameraZoom
): Aim {
	const { ahead, eye, target, shoulder } = seatAt(pose, stand, tilt, zoom);
	const muzzle = walkerMuzzle(pose, stand);
	const pivot = pose.position;
	const anchor = shoulder ? { shoulder } : {};
	if (point) return { ...aimRay(eye, target, point), muzzle, pivot, ...anchor };
	if (tilt === 0) return { origin: eye, direction: ahead, muzzle, pivot, ...anchor };
	const c = Math.cos(tilt);
	return {
		origin: eye,
		direction: { x: ahead.x * c, y: Math.sin(tilt), z: ahead.z * c },
		muzzle,
		pivot,
		...anchor
	};
}

/**
 * Where the walker's gun line (`gunAim` with no cursor) sits on its street
 * seat's aim plane (#4580): for touch and gamepad, so the reticle is drawn
 * where the rounds actually land at every tilt, stand and zoom.
 */
export function gunLineAim(pose: FlightState, stand = 0, tilt = 0, zoom?: CameraZoom): AimPoint {
	const { eye, target } = seatAt(pose, stand, tilt, zoom);
	const { direction } = gunAim(pose, stand, null, tilt, zoom);
	return rayAim(eye, target, direction) ?? { x: 0, y: 0 };
}

/**
 * The machine behind the gun (#929, core/gun/aim arcAim): the camera the
 * reticle's ray leaves, as `gunAim` above, the gun's mount (the pivot: the
 * pod rides at about its height, under Guardian's arms or in Battloid's
 * hand), the machine's facing, and the ground under its soles, `footHeight`
 * below the pivot.
 */
export function gunner(
	pose: FlightState,
	stand: number,
	tilt: number,
	footHeight: number,
	zoom?: CameraZoom
): Gunner {
	const { ahead, eye, target } = seatAt(pose, stand, tilt, zoom);
	return {
		eye,
		target,
		mount: pose.position,
		facing: ahead,
		ground: pose.position.y - footHeight
	};
}

/**
 * The chase view, eased toward the street seat as the transform runs (0 the
 * flight chase, 1 Guardian), and on to Battloid's as it stands (`stand`, 0
 * Guardian .. 1 Battloid, #219). In Guardian the craft is level, so its own
 * forward is the street's. `tilt` looks up or down about the eye (#546).
 */
export function streetView(
	chase: ChaseView,
	pose: FlightState,
	progress: number,
	stand = 0,
	tilt = 0,
	zoom?: CameraZoom
): ChaseView {
	const t = smoothstep(0, 1, progress);
	if (t === 0) return chase;
	const { eye, target, shoulder } = seatAt(pose, stand, tilt, zoom);
	return {
		...chase,
		eye: lerp(chase.eye, eye, t),
		target: lerp(chase.target, target, t),
		...(shoulder ? { shoulder: lerp(pose.position, shoulder, t) } : {}),
		...(zoom?.firstPerson ? { pivot: pose.position } : {})
	};
}

/** A thud: the camera's jolt (metres of aim, core/collision/shake) and the sound's strength (0..1). */
export interface Thud {
	readonly shake: number;
	readonly sound: number;
}

/** Each footfall while it walks. Taste call. */
export const footfallThud: Thud = { shake: 0.35, sound: 0.35 };

/** Battloid's footfall (#219): the whole weight on one foot. Taste call. */
export const battloidFootfallThud: Thud = { shake: 0.55, sound: 0.5 };

/** The footfall at `stand` (0 Guardian .. 1 Battloid). */
export function footfallThudAt(stand: number): Thud {
	if (stand <= 0) return footfallThud;
	const k = Math.min(1, stand);
	return {
		shake: footfallThud.shake + (battloidFootfallThud.shake - footfallThud.shake) * k,
		sound: footfallThud.sound + (battloidFootfallThud.sound - footfallThud.sound) * k
	};
}

/**
 * A landing at `speed` m/s down: nothing below the tuning's thudSpeed (a step
 * down), then harder the faster, full at 25 m/s (a drop of about 14 m).
 */
export function landingThud(speed: number, t: GuardianTuning): Thud | null {
	if (speed < t.thudSpeed) return null;
	const k = clamp((speed - t.thudSpeed) / (25 - t.thudSpeed), 0, 1);
	return { shake: 0.6 + 1.6 * k, sound: 0.55 + 0.45 * k };
}

/**
 * `?seat=<degrees>` (#218, debug): swings the camera round the craft by that
 * much about the vertical, to see Guardian's silhouette side on or from the
 * front, for a card or a bug report. Null without it: the seat is behind.
 */
export function pickSeat(search: string): number | null {
	const raw = new URLSearchParams(search).get('seat')?.trim();
	const n = raw ? Number(raw) : NaN;
	return Number.isFinite(n) ? n : null;
}

/** The view swung `degrees` about the vertical through `centre`. */
export function orbit(view: ChaseView, centre: Vec3, degrees: number): ChaseView {
	if (degrees === 0) return view;
	const a = (degrees * Math.PI) / 180;
	const c = Math.cos(a);
	const s = Math.sin(a);
	const turn = (p: Vec3): Vec3 => {
		const dx = p.x - centre.x;
		const dz = p.z - centre.z;
		return { x: centre.x + dx * c + dz * s, y: p.y, z: centre.z - dx * s + dz * c };
	};
	return {
		...view,
		eye: turn(view.eye),
		target: turn(view.target),
		...(view.shoulder ? { shoulder: turn(view.shoulder) } : {}),
		up: { x: 0, y: 1, z: 0 }
	};
}

/**
 * The view's eye pulled `factor` times as far from `centre` along the ground and
 * dropped to a hand's height over the soles (`?seatdist=`, debug): the machine
 * side on, feet and all, for a card. The aim stays.
 */
export function pull(view: ChaseView, centre: Vec3, factor: number): ChaseView {
	if (factor === 1) return view;
	const out: ChaseView = {
		...view,
		eye: {
			x: centre.x + (view.eye.x - centre.x) * factor,
			y: centre.y - 5,
			z: centre.z + (view.eye.z - centre.z) * factor
		}
	};
	delete out.shoulder;
	return out;
}
