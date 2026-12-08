/**
 * The autopilot handoff into the hull (#200): once the player is close enough
 * to the open breach, control goes and the Veritech flies itself in. First cut,
 * behind `?autopilot=on`; off, nothing here runs.
 *
 * The trigger is proximity, not a precise spot (David, #200): a cone opening
 * out of the breach along its normal. Inside it, heading in, the run stops
 * flying the player's intent and walks the craft along a route from where it
 * is to the centre of the opening, then on into the hold. There is no hand
 * back yet: the run ends at the portal, as before, and the doors close behind
 * the craft (doors.ts). The arrival inside is #215's.
 *
 * Engine-free and stepped on fixed simulation steps, like the rest of core.
 */
import type { FlightState } from '../flight/model';
import {
	add,
	clamp,
	decay,
	dot,
	length,
	rotateVector,
	scale,
	slerp,
	sub,
	type Vec3
} from '../math';
import type { Breach } from './breach';
import { pointAt, sampledPath, tangentAt, type Path } from './path';
import { lookRotation } from './sequencer';

export interface AutopilotTuning {
	/** How far out along the breach's normal the cone reaches, metres. */
	range: number;
	/** The cone's half-angle about the normal, degrees. */
	halfAngle: number;
	/**
	 * The cone's radius at the portal plane, metres. The torn hole is about
	 * 150 x 115 m with its teeth pulled in to about 46 m off centre; 30 keeps a
	 * craft caught close in clear of the lip as it is steered to the centre.
	 */
	apex: number;
	/** The slowest the autopilot flies, metres/second: a crawl in would be a cutscene. */
	speedFloor: number;
	/** Where the route ends, this far inside the plane; the craft flies straight on from there. */
	inside: number;
	/** Time constant the wings level and the nose follows the route with, seconds. */
	levelSeconds: number;
}

/*
 * Taste call (taste:pacing), every figure a guess cheap to change. 600 m out at
 * 25 degrees is the issue's first suggestion. At the cruise speed (120 m/s)
 * that is five seconds of the hull growing in the frame with no hand on the
 * stick; at full throttle three.
 */
export const defaultAutopilotTuning: AutopilotTuning = {
	range: 600,
	halfAngle: 25,
	apex: 30,
	speedFloor: 120,
	inside: 150,
	levelSeconds: 0.35
};

/** `?autopilot=on` turns the handoff on; anything else leaves today's ending. */
export function pickAutopilot(search: string): AutopilotTuning | null {
	const value = new URLSearchParams(search).get('autopilot')?.trim().toLowerCase();
	return value === 'on' ? { ...defaultAutopilotTuning } : null;
}

const forwardOf = (craft: FlightState) => rotateVector(craft.orientation, { x: 0, y: 0, z: 1 });

/**
 * Whether the craft is in the cone in front of the breach and closing on it.
 * A craft flying away from the opening keeps its controls even inside the cone:
 * taking the stick from someone turning away would read as a bug.
 */
export function inBreachCone(craft: FlightState, breach: Breach, tuning: AutopilotTuning): boolean {
	const offset = sub(craft.position, breach.center);
	const out = dot(offset, breach.normal);
	if (!(out > 0 && out <= tuning.range)) return false;
	const across = length(sub(offset, scale(breach.normal, out)));
	const radius = tuning.apex + out * Math.tan((tuning.halfAngle * Math.PI) / 180);
	if (across > radius) return false;
	return dot(forwardOf(craft), sub(breach.center, craft.position)) > 0;
}

const SAMPLES = 64;

/**
 * From the craft's pose to the centre of the opening and on inside: a cubic
 * Bezier that leaves along the craft's nose and arrives along the inward
 * normal, then a straight run `inside` metres into the hold. The run-in shape
 * is the intruder's (sequencer intruderRoute): square on through the middle.
 */
export function autopilotRoute(craft: FlightState, breach: Breach, tuning: AutopilotTuning): Path {
	const p0 = craft.position;
	const c = breach.center;
	const reach = length(sub(c, p0));
	// Handles a third of the way: the curve bends gently and cannot loop.
	const handle = reach / 3;
	const p1 = add(p0, scale(forwardOf(craft), handle));
	const p2 = add(c, scale(breach.normal, handle));
	const samples: Vec3[] = [];
	for (let i = 0; i <= SAMPLES; i++) {
		const t = i / SAMPLES;
		const u = 1 - t;
		samples.push(
			add(
				add(scale(p0, u * u * u), scale(p1, 3 * u * u * t)),
				add(scale(p2, 3 * u * t * t), scale(c, t * t * t))
			)
		);
	}
	const end = add(c, scale(breach.normal, -tuning.inside));
	const straight = 8;
	for (let i = 1; i <= straight; i++) samples.push(add(c, scale(sub(end, c), i / straight)));
	return sampledPath(samples);
}

export interface Autopilot {
	readonly path: Path;
	/** Arc length covered along `path`; past its end the craft flies straight on. */
	readonly travelled: number;
	/** Held from the moment it engaged. */
	readonly speed: number;
}

export function engageAutopilot(
	craft: FlightState,
	breach: Breach,
	tuning: AutopilotTuning
): Autopilot {
	return {
		path: autopilotRoute(craft, breach, tuning),
		travelled: 0,
		speed: Math.max(craft.speed, tuning.speedFloor)
	};
}

/** One fixed step along the route. The player's intent is not an input. */
export function stepAutopilot(
	autopilot: Autopilot,
	craft: FlightState,
	dtMs: number,
	tuning: AutopilotTuning
): { autopilot: Autopilot; craft: FlightState } {
	const { path, speed } = autopilot;
	const travelled = autopilot.travelled + (speed * dtMs) / 1000;
	const along = clamp(travelled, 0, path.total);
	const heading = tangentAt(path, along);
	const position = add(pointAt(path, along), scale(heading, travelled - along));
	// Eased, not set: the nose already points along the route where it starts,
	// so what this mostly turns is the roll, which would otherwise snap level.
	const orientation = slerp(
		craft.orientation,
		lookRotation(heading),
		1 - decay(dtMs, tuning.levelSeconds)
	);
	return { autopilot: { ...autopilot, travelled }, craft: { position, orientation, speed } };
}

/** A craft that crossed under its own control, with the doors on: it coasts on in. */
export function coast(craft: FlightState, dtMs: number): FlightState {
	return {
		...craft,
		position: add(craft.position, scale(forwardOf(craft), (craft.speed * dtMs) / 1000))
	};
}
