/**
 * Guardian mode (#218): the Veritech's half-fighter, half-robot form, legs
 * down, gun pod in hand, and the city's ground movement. One press transforms
 * Fighter to Guardian and back (Canon.md: Fighter, Guardian, Battloid; never
 * the Macross word). Battloid stays cut (CutList).
 *
 * The run (core/run.ts) keeps flying the craft with the flight model while the
 * form is Fighter and the transform is at rest; from the press on, this steps
 * it instead: the transform itself, gravity, the walk, the stomp, the landing
 * thud, and the takeoff that hands back to the flight model at flying speed.
 *
 * Engine-free, on the run's fixed steps. The craft stays a FlightState (the
 * pivot is the model's centre, as in flight), so the camera, the renderer and
 * the HUD read it unchanged. In Guardian its orientation is a pure heading:
 * it never pitches or rolls under gravity, so the player never wonders which
 * way is up.
 *
 * Every number in `defaultGuardianTuning` is a taste guess (#218's card).
 */
import type { Biome } from '../city/pick';
import type { Graze } from '../collision/graze';
import type { Box } from '../collision/proxy';
import type { FlightState } from '../flight/model';
import { heightAbove } from '../gear/gear';
import type { InputIntent } from '../input/intent';
import { approach, clamp, multiply, rotateVector, slerp, type Quat } from '../math';

export interface GuardianTuning {
	/** Seconds for the whole transform, either way. */
	transformSeconds: number;
	/** m/s^2. Heavier than Earth's on purpose: a machine that drops, not one that floats. */
	gravity: number;
	/** Ground speed (m/s) at full throttle, or with the stick pushed forward. */
	walkSpeed: number;
	/** Pulling the stick back walks it backward, this fast. */
	reverseSpeed: number;
	/** Boost on the ground: the thrusters skate it, feet planted. */
	dashSpeed: number;
	/** Degrees per second, from the turn and the roll inputs alike. */
	turnRate: number;
	/** Seconds to reach a new ground speed: the weight. */
	groundResponse: number;
	/** Seconds to shed speed in the air: the transform is an air brake. */
	airResponse: number;
	/** Upward m/s^2 from the leg thrusters while boost is held in the air. */
	hoverThrust: number;
	/** Seconds for a banked fighter to level out into Guardian. */
	levelSeconds: number;
	/**
	 * Height (m) of the pivot (the model's centre) above the soles in the
	 * Guardian pose, measured off the `guardian` asset (#218).
	 */
	footHeight: number;
	/** A ledge this high (m) is stepped onto rather than walked into. */
	stepUp: number;
	/** Metres per footfall at a slow walk. */
	strideLength: number;
	/** The most footfalls a second: faster than this the stride lengthens instead. */
	maxCadence: number;
	/** Turning in place stomps too: metres of stride per radian turned. */
	turnStride: number;
	/** How far (radians) each leg swings fore and aft about its hip. */
	swing: number;
	/** How far (m) the body drops onto each footfall. */
	bob: number;
	/** Landing slower than this (m/s) is a step down, not a thud. */
	thudSpeed: number;
	/** Taking off: the climb (m/s) and nose-up (degrees) it leaves the street with. */
	takeoffClimb: number;
	takeoffPitch: number;
}

export const defaultGuardianTuning: GuardianTuning = {
	transformSeconds: 1.1,
	gravity: 22,
	walkSpeed: 26,
	reverseSpeed: 10,
	dashSpeed: 55,
	turnRate: 80,
	groundResponse: 0.45,
	airResponse: 0.9,
	hoverThrust: 19,
	levelSeconds: 0.18,
	footHeight: 6.47,
	stepUp: 1.2,
	strideLength: 7,
	maxCadence: 2.2,
	turnStride: 5,
	swing: 0.32,
	bob: 0.35,
	thudSpeed: 4,
	takeoffClimb: 14,
	takeoffPitch: 14
};

/**
 * `?guardian=on` (#218), and only in the city (`?biome=city`): there is no
 * ground in space. Off by default: it is a foundation waiting on David's card.
 */
export function pickGuardian(search: string, biome: Biome): GuardianTuning | null {
	if (biome !== 'city') return null;
	const raw = new URLSearchParams(search).get('guardian')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true' ? { ...defaultGuardianTuning } : null;
}

export type Form = 'fighter' | 'guardian';

export interface ModeState {
	/** The form it is headed for: the last press decides. */
	readonly form: Form;
	/** 0 is Fighter, 1 is Guardian; the transform runs between. */
	readonly progress: number;
	/** Vertical speed, m/s, while this steps the craft. */
	readonly vy: number;
	/** Feet on something. */
	readonly grounded: boolean;
	/** Footfalls so far, fractional: the walk cycle's phase. */
	readonly stride: number;
	/** 0..1: how much the legs are walking, eased so they settle when it stops. */
	readonly gait: number;
}

export function createMode(): ModeState {
	return { form: 'fighter', progress: 0, vy: 0, grounded: false, stride: 0, gait: 0 };
}

/** The transform press: head for the other form, from wherever the transform is. */
export function toggleForm(mode: ModeState): ModeState {
	return { ...mode, form: mode.form === 'fighter' ? 'guardian' : 'fighter' };
}

/** Whether this module steps the craft: anything but a fighter at rest. */
export function grounded(mode: ModeState | null): boolean {
	return !!mode && (mode.form === 'guardian' || mode.progress > 0);
}

/** A level craft turned `psi` radians about +Y: nose +Z swung toward +X. */
export function level(psi: number): Quat {
	return { x: 0, y: Math.sin(psi / 2), z: 0, w: Math.cos(psi / 2) };
}

/** The heading of a craft's nose, flattened onto the ground (radians, as `level`). */
export function heading(q: Quat): number {
	const f = rotateVector(q, { x: 0, y: 0, z: 1 });
	if (Math.hypot(f.x, f.z) < 1e-6) {
		// Straight up or down: the belly says which way it faces.
		const u = rotateVector(q, { x: 0, y: f.y > 0 ? -1 : 1, z: 0 });
		return Math.atan2(u.x, u.z);
	}
	return Math.atan2(f.x, f.z);
}

/** Nose up by `radians` about the craft's own wing axis. */
function pitchUp(q: Quat, radians: number): Quat {
	const h = -radians / 2;
	return multiply(q, { x: Math.sin(h), y: 0, z: 0, w: Math.cos(h) });
}

export interface GuardianWorld {
	/** What it collides with: the run's hull graze (the city). */
	readonly graze: Graze;
	/** That graze's sphere radius: the sphere rides high enough to clear the street. */
	readonly grazeRadius: number;
	/** What it stands on. */
	readonly ground: readonly Box[];
	/** The flight model's floor: takeoff hands over no slower. */
	readonly minSpeed: number;
}

export interface GuardianStep {
	readonly mode: ModeState;
	readonly craft: FlightState;
	/** A foot came down this step. */
	readonly footfall: boolean;
	/** It landed this step, this fast (m/s down); null otherwise. Thuds above thudSpeed. */
	readonly landed: number | null;
}

export function stepGuardian(
	mode: ModeState,
	craft: FlightState,
	intent: InputIntent,
	dtMs: number,
	t: GuardianTuning,
	world: GuardianWorld
): GuardianStep {
	const dt = dtMs / 1000;
	const rate = dt / t.transformSeconds;
	const toGuardian = mode.form === 'guardian';
	const progress = clamp(mode.progress + (toGuardian ? rate : -rate), 0, 1);
	const taking = !toGuardian;

	// Heading: both turn inputs steer; nothing rolls.
	const turn = clamp(intent.yaw + intent.roll, -1, 1) * ((t.turnRate * Math.PI) / 180) * dt;
	const psi = heading(craft.orientation) + turn;
	const flat = level(psi);

	// The speed along the heading, and the vertical one.
	let speed = craft.speed;
	let vy = mode.vy;
	const forward = rotateVector(craft.orientation, { x: 0, y: 0, z: 1 });
	if (mode.progress === 0 && toGuardian) {
		// The press, from flight: carry the flight path's climb or dive into vy.
		speed = craft.speed * Math.hypot(forward.x, forward.z);
		vy = craft.speed * forward.y;
	}
	let orientation: Quat;
	if (taking) {
		// Takeoff: thrust takes over from gravity, it climbs out and gathers speed.
		const target = Math.max(world.minSpeed * 1.2, speed);
		speed = approach(speed, target, dtMs, t.transformSeconds / 4);
		vy = approach(vy, t.takeoffClimb, dtMs, t.transformSeconds / 4);
		const lift = ((1 - progress) * t.takeoffPitch * Math.PI) / 180;
		orientation = slerp(craft.orientation, pitchUp(flat, lift), -Math.expm1(-dt / 0.08));
	} else {
		const dash = intent.boost && mode.grounded;
		const drive = clamp(intent.throttle - intent.pitch, -1, 1);
		const target = dash ? t.dashSpeed : drive >= 0 ? drive * t.walkSpeed : drive * t.reverseSpeed;
		speed = approach(speed, target, dtMs, mode.grounded ? t.groundResponse : t.airResponse);
		vy -= t.gravity * dt;
		if (intent.boost && !mode.grounded) vy += t.hoverThrust * dt;
		orientation =
			progress >= 1 && mode.progress >= 1
				? flat
				: slerp(craft.orientation, flat, -Math.expm1(-dt / t.levelSeconds));
	}

	const ahead = rotateVector(flat, { x: 0, y: 0, z: 1 });
	const moved: FlightState = {
		orientation,
		speed,
		position: {
			x: craft.position.x + ahead.x * speed * dt,
			y: craft.position.y + vy * dt,
			z: craft.position.z + ahead.z * speed * dt
		}
	};
	// The graze's sphere rides on the feet, high enough to miss the street: it
	// stops walls, and the ground below is the feet's business.
	const lift = Math.max(0, world.grazeRadius + 0.5 - t.footHeight);
	const raise = (s: FlightState): FlightState => ({
		...s,
		position: { ...s.position, y: s.position.y + lift }
	});
	const hit = world.graze(raise(craft), raise(moved), dtMs).state.position;
	const position = { x: hit.x, y: hit.y - lift, z: hit.z };

	// The ground under the soles, found from a step's height above them.
	const sole = position.y - t.footHeight;
	const probe = { x: position.x, y: sole + t.stepUp, z: position.z };
	const top = probe.y - heightAbove(world.ground, probe);
	let isGrounded = false;
	let landed: number | null = null;
	if (sole <= top && vy <= 0) {
		position.y = top + t.footHeight;
		if (!mode.grounded) landed = -vy;
		vy = 0;
		isGrounded = true;
	}

	// The walk cycle: stride from distance and from turning on the spot.
	const walking = isGrounded && !taking && !(intent.boost && isGrounded);
	const pace = Math.abs(speed) + (Math.abs(turn) / dt) * t.turnStride;
	const cadence = walking ? Math.min(pace / t.strideLength, t.maxCadence) : 0;
	const stride = mode.stride + cadence * dt;
	const footfall = walking && pace > 0.5 && Math.floor(stride) > Math.floor(mode.stride);
	const gaitTarget = walking && pace > 0.5 ? 1 : 0;

	return {
		mode: {
			form: mode.form,
			progress,
			vy,
			grounded: isGrounded,
			stride,
			gait: approach(mode.gait, gaitTarget, dtMs, 0.2)
		},
		craft: { ...moved, position },
		footfall,
		landed
	};
}

export interface Gait {
	/** Each leg's swing about its hip, radians; positive carries the foot forward. */
	readonly right: number;
	readonly left: number;
	/** The body's drop (m, negative down) onto the footfall. */
	readonly bob: number;
}

/**
 * The legs and body for the walk cycle's phase. A footfall lands on each whole
 * stride, legs at full spread and the body at its lowest; mid-stride the legs
 * pass and the body rides highest.
 */
export function gait(mode: ModeState, t: GuardianTuning): Gait {
	if (mode.gait === 0) return { right: 0, left: 0, bob: 0 };
	const phase = Math.PI * mode.stride;
	const right = t.swing * mode.gait * Math.cos(phase);
	return {
		right,
		left: -right,
		bob: t.bob * mode.gait * (Math.abs(Math.sin(phase)) - 1)
	};
}
