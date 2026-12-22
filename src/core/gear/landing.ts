/**
 * The fighter lands on its gear (#1513). David (2026-12-14): "when the fighter
 * is low enough and slow enough extend the landing gear. if it touches down,
 * play the tire screech, and there it suffers from no damage. as long as the
 * throttle is low they can taxi very slowly with a large turn radius. with
 * enough speed they can get lift and auto-retract landing gear."
 *
 * The gear's own up and down is #229's (gear/gear.ts). This is what happens
 * when it meets the ground: `touchesDown` says whether a step's descent is a
 * landing (gear down, gentle, wings level) rather than a hit, `landedCraft`
 * sets the craft on its wheels, and `stepTaxi` rolls it: slowly, on a wide
 * turn, with the throttle low; past `taxiThrottle` it is the spare's take-off
 * roll (spare/takeoff `stepRoll`), up to `rotate` and into the air. A belly
 * landing or a hard dive is still a hit, as before.
 *
 * Engine-free, on the run's fixed steps (core/run.ts). Every number is a
 * guess (taste:pacing), not yet seen by David.
 */
import type { FlightState } from '../flight/model';
import { groundInput } from '../input/strafe';
import type { InputIntent } from '../input/intent';
import { clamp, rotateVector } from '../math';
import {
	headingOn,
	levelAt,
	noseStep,
	stepRoll,
	TAKEOFF,
	wheelHeight,
	type Wheels
} from '../spare/takeoff';
import type { GearState } from './gear';

export const LANDING = {
	/**
	 * Metres over the body's lowest reach at which the wheels meet the ground:
	 * the touchdown is caught a step or two before the belly would scrape.
	 */
	margin: 1,
	/** The gear must be at least this far down (0 to 1): a gear still swinging out is a belly landing. */
	minExtension: 0.9,
	/**
	 * The fastest sink (m/s) the gear takes; faster is a hard landing, a hit as
	 * before. A throttled-back approach under the city's gravity sinks about 31.
	 */
	maxSink: 45,
	/** The nose may be at most this far (degrees) below the horizon... */
	maxPitchDown: 40,
	/** ...and the wings banked at most this far. */
	maxBank: 40,
	/** Top taxi speed (m/s), at `taxiThrottle`; the throttle shut, it stops. */
	taxiSpeed: 15,
	/** At or under this throttle (0 to 1) it taxis; past it, or on boost, it rolls for take-off. */
	taxiThrottle: 0.3,
	/** m/s^2 the brakes take off down to the taxi speed (from a touchdown at 60 m/s, about 4 s). */
	brake: 12,
	/** m/s^2 it gathers taxi speed. */
	taxiAccel: 4,
	/** The turn's radius (m) at full stick, whatever the speed: a plane on a runway, not a car. */
	turnRadius: 45,
	/**
	 * Under this speed (m/s) the stick still turns it as if at it: a slow pivot
	 * on the nosewheel, so a craft stopped nose-on to a wall can turn away.
	 */
	pivotSpeed: 3,
	/**
	 * What stands this far (m) over the street is a wall to the taxi: the fins
	 * stand 5.1 m up at the ride height. Not the spare's 30 m (spare/takeoff
	 * `clearHeight`), which counts a signal gantry's crossbar as a wall.
	 */
	clearHeight: 6,
	/**
	 * The most (m) the ground may drop away under the wheels in one step and the
	 * taxi still ride it down (#1630 review): a ramp or a kerb. More, a roof's
	 * edge, and the wheels leave it: the craft is flying again, under gravity.
	 * Up, it rides what is under the kerb (spare/takeoff `kerb`); higher is a wall.
	 */
	stepDown: 1
} as const;

export type LandingTuning = typeof LANDING;

/** Wheels on the ground after a landing: rolling, taxiing, nobody's brakes to release. */
export function landedWheels(throttle: number): Wheels {
	return { rolling: true, throttle, taxi: true };
}

/** The pivot's height (m) over the ground at or under which the wheels touch: `reach` is the body's below its pivot. */
export function touchHeight(reach: number, t: LandingTuning = LANDING): number {
	return Math.max(TAKEOFF.rideHeight, reach) + t.margin;
}

/**
 * Whether this step's move, `before` to `after`, `height` over the ground at
 * its end, sets the craft down on its gear: the gear down, within
 * `touchHeight` of the ground, sinking (not climbing) no faster than
 * `maxSink`, the nose not steeply down and the wings near level.
 */
export function touchesDown(
	before: FlightState,
	after: FlightState,
	gear: GearState | null,
	height: number,
	reach: number,
	dtMs: number,
	t: LandingTuning = LANDING
): boolean {
	if (!(height <= touchHeight(reach, t))) return false;
	if (before.position.y < after.position.y) return false;
	return onGear(before, after, gear, dtMs, t);
}

/**
 * Whether the craft meets the ground on its wheels this step rather than its
 * belly: the gear down, sinking no faster than `maxSink` (or climbing: the
 * tail on the rotation, #1513), the nose not steeply down, the wings near
 * level. A floor contact that passes is the wheels', no hit.
 */
export function onGear(
	before: FlightState,
	after: FlightState,
	gear: GearState | null,
	dtMs: number,
	t: LandingTuning = LANDING
): boolean {
	if (!gear?.down || gear.extension < t.minExtension) return false;
	const sink = (before.position.y - after.position.y) / (dtMs / 1000);
	if (sink > t.maxSink) return false;
	const f = rotateVector(after.orientation, { x: 0, y: 0, z: 1 });
	if (-f.y > Math.sin((t.maxPitchDown * Math.PI) / 180)) return false;
	const up = rotateVector(after.orientation, { x: 0, y: 1, z: 0 });
	const right = rotateVector(after.orientation, { x: 1, y: 0, z: 0 });
	// The bank: the wings' tilt off level, whatever the pitch.
	if (Math.abs(right.y) > Math.sin((t.maxBank * Math.PI) / 180) || up.y <= 0) return false;
	return true;
}

/** The craft set on its wheels where it came down: level on its heading, at the ride height, its ground speed kept. */
export function landedCraft(after: FlightState, height: number): FlightState {
	const f = rotateVector(after.orientation, { x: 0, y: 0, z: 1 });
	const ground = after.position.y - height;
	return {
		position: { x: after.position.x, y: ground + TAKEOFF.rideHeight, z: after.position.z },
		orientation: levelAt(headingOn(after.orientation)),
		speed: after.speed * Math.hypot(f.x, f.z)
	};
}

/**
 * The craft after a step on its wheels, put on the ground under it (#1630
 * review): `street` the ground it rolled from, `floor` the ground's top under
 * where it ended (kerb-high steps up included, -Infinity for none). Within
 * `stepDown` below, it rides the ground; further, it is airborne where it is,
 * and the flight's gravity takes it.
 */
export function onGround(
	craft: FlightState,
	street: number,
	floor: number,
	t: LandingTuning = LANDING
): { readonly craft: FlightState; readonly airborne: boolean } {
	if (!(floor >= street - t.stepDown)) return { craft, airborne: true };
	const y = floor + wheelHeight(craft.orientation);
	if (y === craft.position.y) return { craft, airborne: false };
	return { craft: { ...craft, position: { ...craft.position, y } }, airborne: false };
}

/** Whether this throttle taxis rather than rolls for take-off. */
export function taxiing(intent: InputIntent, t: LandingTuning = LANDING): boolean {
	return !intent.boost && intent.throttle <= t.taxiThrottle;
}

/**
 * One step on the wheels after a landing. Low throttle: the speed follows the
 * throttle up to `taxiSpeed` (brakes above it), and the stick turns it on
 * `turnRadius`. More throttle: the take-off roll, which lifts off at `rotate`.
 * `blocked` as for spare/takeoff: a wall at the nose stops it dead.
 */
export function stepTaxi(
	craft: FlightState,
	intent: InputIntent,
	dtMs: number,
	blocked: (x: number, z: number) => boolean,
	t: LandingTuning = LANDING
): { readonly craft: FlightState; readonly airborne: boolean } {
	if (!taxiing(intent, t)) {
		const roll = stepRoll(craft, { rolling: true, throttle: null }, intent, dtMs, blocked);
		return { craft: roll.craft, airborne: roll.airborne };
	}
	const dt = dtMs / 1000;
	const target = t.taxiSpeed * clamp(intent.throttle / t.taxiThrottle, 0, 1);
	const v = Math.max(0, craft.speed);
	const speed =
		v > target ? Math.max(target, v - t.brake * dt) : Math.min(target, v + t.taxiAccel * dt);
	const steer = groundInput(intent);
	const stick = clamp(steer.turn + steer.strafe, -1, 1);
	const psi =
		headingOn(craft.orientation) + ((stick * Math.max(speed, t.pivotSpeed)) / t.turnRadius) * dt;
	const fx = Math.sin(psi),
		fz = Math.cos(psi);
	const x = craft.position.x + fx * speed * dt,
		z = craft.position.z + fz * speed * dt;
	// Its nose level, or coming down from a take-off roll cut short (#2507).
	const to = blocked(x + fx * 7, z + fz * 7)
		? { x: craft.position.x, z: craft.position.z, psi, speed: 0 }
		: { x, z, psi, speed };
	return { craft: noseStep(craft, to, false, dtMs).craft, airborne: false };
}
