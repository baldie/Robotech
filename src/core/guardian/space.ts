/**
 * Transforming in space (#905, David in session 2026-12-11: "player should be
 * able to transform in outer space - there is just no gravity"). Guardian and
 * Battloid in the space biome take the city's transform, controls, weapons and
 * aim; only the physics differ. There is no ground, so no gravity, no gear, no
 * footfalls, no landing: the machine drifts and manoeuvres on its thrusters in
 * three dimensions, with damping so it stays controllable.
 *
 * - The stick thrusts along the view line (the heading tilted by the look,
 *   #546), so looking up or down and pushing forward climbs or dives.
 * - Boost (Shift, the pad's boost) thrusts straight up, as Guardian's hover
 *   does in the city; let go and the climb damps out.
 * - Strafe slides sideways, as on the street.
 *
 * Into the breach (core/run, #2877): the autopilot takes a Guardian or Battloid
 * that comes in through its cone, whichever way it faces, and folds it back to
 * Fighter on the way in.
 *
 * Ships standard; `?spacetransform=off` is the kill switch (today's space:
 * Fighter only). Every number is a taste guess (pacing). Engine-free.
 */
import type { Vec3 } from '../math';
import type { Breach } from '../mission/breach';
import type { GuardianTuning } from './mode';

export interface SpaceThrustTuning {
	/** Seconds: the time constant the velocity damps toward the stick's with. */
	readonly response: number;
	/** m/s straight up on boost. */
	readonly climb: number;
}

/**
 * About a second's damping: a fighter's 150 m/s carried into Guardian is
 * mostly bled off in two to three seconds, a walk's pace settles at once.
 * The climb is Guardian's takeoff climb, a touch quicker.
 */
export const SPACE_THRUST: SpaceThrustTuning = {
	response: 0.9,
	climb: 18
};

/** `?spacetransform=off` (#905): the kill switch. On unless it says off. */
export function pickSpaceTransform(search: string): boolean {
	const raw = new URLSearchParams(search).get('spacetransform')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * The city's Guardian tuning for space: no cover, no hop, no reaching in.
 * Each of those stands on, or reaches into, something that is not there.
 */
export function spaceTuning(tuning: GuardianTuning): GuardianTuning {
	return { ...tuning, cover: null, hop: null, reach: null };
}

/**
 * The thrusters' target velocity in space (#905), world-aligned: `ahead` and
 * `right` are the flat heading's axes, `look` the view's tilt (radians, up
 * positive), `drive` the stick's -1..1 forward, `strafe` its -1..1 sideways.
 * Returns the speed along the heading, the sideways speed and the climb.
 */
export function thrustTarget(
	drive: number,
	strafe: number,
	boost: boolean,
	look: number,
	pace: { readonly forward: number; readonly reverse: number; readonly strafe: number },
	tuning: SpaceThrustTuning
): { speed: number; side: number; vy: number } {
	const along = drive >= 0 ? drive * pace.forward : drive * pace.reverse;
	return {
		speed: along * Math.cos(look),
		side: strafe * pace.strafe,
		vy: along * Math.sin(look) + (boost ? tuning.climb : 0)
	};
}

/**
 * Whether `at` is inside the autopilot's cone off the breach, whichever way the
 * craft faces: mission/autopilot adds the nose (a Fighter, `inBreachCone`) or
 * the way it is moving (a Guardian or Battloid, `machineComing`).
 */
export function nearBreach(
	at: Vec3,
	breach: Breach,
	cone: { readonly range: number; readonly halfAngle: number; readonly apex: number }
): boolean {
	const ox = at.x - breach.center.x;
	const oy = at.y - breach.center.y;
	const oz = at.z - breach.center.z;
	const n = breach.normal;
	const out = ox * n.x + oy * n.y + oz * n.z;
	if (!(out > 0 && out <= cone.range)) return false;
	const across = Math.hypot(ox - n.x * out, oy - n.y * out, oz - n.z * out);
	return across <= cone.apex + out * Math.tan((cone.halfAngle * Math.PI) / 180);
}
