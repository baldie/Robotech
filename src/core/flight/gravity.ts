/**
 * Gravity inside the SDF-1 (#215). In space the fighter flies the arcade
 * model as it always has: no weight. Inside Macross City the ship's gravity
 * is normal (Canon.md), and the change from weightless to weight is the beat:
 * felt in the controls before it is understood.
 *
 * Kept small and arcade on purpose. The flight model still owns speed and
 * turning; gravity only adds a sink the wings cannot hold up, and lets the
 * nose follow the craft's real path down:
 *
 * - The wings carry up to (speed / liftSpeed)^2 of the weight, along the
 *   craft's own up. Level at cruise that is all of it; slow, steeply banked
 *   or inverted it is less, and the rest is a sink.
 * - The sink gathers toward its target over `settleSeconds` rather than at
 *   once, so a craft that arrives falling settles, and one that slows sags.
 * - The nose turns toward the way the craft is really going (its velocity,
 *   sink included) over `noseSeconds`: a heavy craft noses down as it sinks.
 *
 * Engine-free, stepped on the run's fixed steps (core/run.ts). The sink is the
 * run's `fall`, carried between steps.
 */
import { clamp, decay, multiply, normalizeQuat, rotateVector, type Quat } from '../math';
import type { FlightState } from './model';

export interface GravityTuning {
	/** At this speed (m/s), wings level, lift carries the whole weight. */
	liftSpeed: number;
	/** The sink (m/s) with no lift at all: the fastest it falls. */
	maxFall: number;
	/** Time constant (s) of the sink gathering toward its target. */
	settleSeconds: number;
	/** Time constant (s) of the nose turning toward the craft's path. */
	noseSeconds: number;
}

/**
 * Taste call (taste:pacing), every number a guess. The flight model's floor is
 * 40 m/s and its 50% cruise 120 (flight/model.ts). At cruise a bank to about
 * 55 degrees still holds height; harder banks, the throttle at idle or a craft
 * upside down sink, up to 40 m/s. Light enough that flying the streets stays
 * flying, heavy enough that it is not space.
 */
export const defaultGravity: GravityTuning = {
	liftSpeed: 90,
	maxFall: 40,
	settleSeconds: 0.5,
	noseSeconds: 1.2
};

/** How much of the weight the wings carry, 0 to 1. */
export function support(craft: FlightState, tuning: GravityTuning): number {
	const up = rotateVector(craft.orientation, { x: 0, y: 1, z: 0 });
	const lift = (craft.speed / tuning.liftSpeed) ** 2;
	return clamp(lift * Math.max(0, up.y), 0, 1);
}

/** One fixed step of weight on a craft the flight model has just moved. */
export function stepGravity(
	craft: FlightState,
	fall: number,
	dtMs: number,
	tuning: GravityTuning
): { craft: FlightState; fall: number } {
	const target = (1 - support(craft, tuning)) * tuning.maxFall;
	const remaining = decay(dtMs, tuning.settleSeconds);
	const next = target + (fall - target) * remaining;
	// Snap the last of a dying sink, so a settled craft holds its height exactly.
	const sink = next < 1e-3 && target === 0 ? 0 : next;
	const dt = dtMs / 1000;
	const position = { ...craft.position, y: craft.position.y - sink * dt };
	return {
		craft: { ...craft, position, orientation: noseDown(craft, sink, dtMs, tuning.noseSeconds) },
		fall: sink
	};
}

/** The nose turned part of the way toward the craft's velocity, sink included. */
export function noseDown(craft: FlightState, sink: number, dtMs: number, seconds: number): Quat {
	if (sink <= 0) return craft.orientation;
	const f = rotateVector(craft.orientation, { x: 0, y: 0, z: 1 });
	const v = { x: f.x * craft.speed, y: f.y * craft.speed - sink, z: f.z * craft.speed };
	const n = Math.hypot(v.x, v.y, v.z);
	if (n < 1e-6) return craft.orientation;
	// Axis f x v, angle between them; nothing to turn when they line up.
	const ax = (f.y * v.z - f.z * v.y) / n;
	const ay = (f.z * v.x - f.x * v.z) / n;
	const az = (f.x * v.y - f.y * v.x) / n;
	const sin = Math.hypot(ax, ay, az);
	if (sin < 1e-9) return craft.orientation;
	const cos = (f.x * v.x + f.y * v.y + f.z * v.z) / n;
	const angle = Math.atan2(sin, cos) * (1 - decay(dtMs, seconds));
	const h = Math.sin(angle / 2) / sin;
	const turn = { x: ax * h, y: ay * h, z: az * h, w: Math.cos(angle / 2) };
	return normalizeQuat(multiply(turn, craft.orientation));
}

/**
 * Gravity for the city: on unless `?gravity=off` (or `0`, `false`), which
 * flies it weightless as before. `?gravity=<scale>`, above 0 and at most 3,
 * scales the pull: the sink by it, the speed lift needs by its square root.
 */
export function pickGravity(search: string): GravityTuning | null {
	const raw = new URLSearchParams(search).get('gravity')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	if (raw === 'off' || raw === '0' || raw === 'false') return null;
	const k = raw ? Number(raw) : NaN;
	if (!(k > 0 && k <= 3)) return { ...defaultGravity };
	return {
		...defaultGravity,
		maxFall: defaultGravity.maxFall * k,
		liftSpeed: defaultGravity.liftSpeed * Math.sqrt(k)
	};
}
