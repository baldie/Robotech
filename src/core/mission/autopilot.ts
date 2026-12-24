/**
 * The autopilot handoff into the hull (#200): once the player is close enough
 * to the open breach, control goes and the Veritech flies itself in. On by
 * default since #302; `?autopilot=off` turns it off, and then nothing here runs.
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
import { nearBreach } from '../guardian/space';
import {
	add,
	approach,
	clamp,
	cross,
	multiply,
	normalizeQuat,
	type Quat,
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
	 * 75 x 57.5 m (#343) with its teeth pulled in to about 23 m off centre; 8
	 * keeps a craft caught close in, wingtips and all, clear of the lip as it
	 * is steered to the centre (mission/clearance.test.ts).
	 */
	apex: number;
	/** The slowest the autopilot flies, metres/second: a crawl in would be a cutscene. */
	speedFloor: number;
	/** Where the route ends, this far inside the plane; the craft flies straight on from there. */
	inside: number;
	/** Time constant the wings level with, seconds. The nose follows the route exactly. */
	levelSeconds: number;
	/** Time constant a slow craft gathers speed to the floor with, seconds. */
	rampSeconds: number;
	/**
	 * How far off the breach's inward normal the nose may point and still be
	 * taken, degrees. Close in, a craft flying across the opening would need a
	 * turn tighter than any the route could fly without a lurch.
	 */
	maxNoseAngle: number;
	/**
	 * The slowest a Guardian or Battloid is carried on while it folds back to
	 * Fighter (#2877), metres/second: a walk's pace, so the fold is seen. It
	 * gathers speed once it is a Fighter.
	 */
	foldFloor: number;
	/** Time constant such a machine turns onto the route with, seconds: it may face any way. */
	turnSeconds: number;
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
	apex: 8,
	speedFloor: 120,
	inside: 150,
	levelSeconds: 0.35,
	rampSeconds: 0.6,
	maxNoseAngle: 65,
	foldFloor: 30,
	turnSeconds: 0.45
};

/**
 * The handoff is how the game plays (#302, David's verdict on #215): the
 * autopilot takes the craft through the breach. `?autopilot=off` is a debug
 * kill switch for #200's old ending, unless `?arrival=on` asks for the arrival
 * the autopilot leads to.
 */
export function pickAutopilot(search: string): AutopilotTuning | null {
	const params = new URLSearchParams(search);
	const said = (key: string) => params.get(key)?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	const off = said('autopilot') === 'off' && said('arrival') !== 'on';
	return off ? null : { ...defaultAutopilotTuning };
}

const forwardOf = (craft: FlightState) => rotateVector(craft.orientation, { x: 0, y: 0, z: 1 });

/**
 * Whether the craft is in the cone in front of the breach and closing on it.
 * A craft flying away from the opening keeps its controls even inside the cone:
 * taking the stick from someone turning away would read as a bug.
 */
export function inBreachCone(craft: FlightState, breach: Breach, tuning: AutopilotTuning): boolean {
	if (!nearBreach(craft.position, breach, tuning)) return false;
	const nose = forwardOf(craft);
	if (-dot(nose, breach.normal) < Math.cos((tuning.maxNoseAngle * Math.PI) / 180)) return false;
	return dot(nose, sub(breach.center, craft.position)) > 0;
}

/** Moving at least this fast (m/s) towards the opening is coming in, away from it is leaving. */
const CLOSING = 1;
/** The most speed off the route's line (m/s) it may drop as it is taken: past a walk, a lurch. */
const MAX_ASIDE = 40;

/**
 * Whether the autopilot takes a Guardian or Battloid (#2877), and the velocity
 * it goes in with; null leaves it its controls. A machine moves any way it
 * likes whichever way it faces, so inside the Fighter's cone it is where it is
 * going that counts: closing on the opening, it is taken, backing or sidling
 * in too. Holding still it is taken if it faces the opening, as a Fighter
 * would be; drawing away it never is. One still carrying a flight's speed
 * across the opening is taken once its thrusters have bled that off.
 */
export function machineComing(
	craft: FlightState,
	velocity: Vec3,
	breach: Breach,
	tuning: AutopilotTuning
): Vec3 | null {
	if (!nearBreach(craft.position, breach, tuning)) return null;
	const toHole = sub(breach.center, craft.position);
	const inward = scale(toHole, 1 / length(toHole));
	const closing = dot(velocity, inward);
	if (closing < -CLOSING) return null;
	if (closing < CLOSING && !inBreachCone(craft, breach, tuning)) return null;
	const along = scale(inward, Math.max(0, closing));
	return length(sub(velocity, along)) > MAX_ASIDE ? null : along;
}

const SAMPLES = 64;

/**
 * From the craft's pose to the centre of the opening and on inside: a cubic
 * Bezier that leaves along the craft's nose and arrives along the inward
 * normal, then a straight run `inside` metres into the hold. The run-in shape
 * is the intruder's (sequencer intruderRoute): square on through the middle.
 */
export function autopilotRoute(
	craft: FlightState,
	breach: Breach,
	tuning: AutopilotTuning,
	/** The way it sets off: the nose's, unless it is a machine that may face any way. */
	leaving: Vec3 = forwardOf(craft)
): Path {
	const p0 = craft.position;
	const c = breach.center;
	const reach = length(sub(c, p0));
	// Handles a third of the way: the curve bends gently and cannot loop.
	const handle = reach / 3;
	const p1 = add(p0, scale(leaving, handle));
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
	/** The speed now, metres/second. */
	readonly speed: number;
	/** The speed it gathers to and holds: the craft's own, or the floor if that is faster. */
	readonly cruise: number;
	/** Taken as a Guardian or Battloid (#2877): the nose eases onto the route. Absent: it follows it exactly. */
	readonly machine?: true;
}

export function engageAutopilot(
	craft: FlightState,
	breach: Breach,
	tuning: AutopilotTuning
): Autopilot {
	return {
		path: autopilotRoute(craft, breach, tuning),
		travelled: 0,
		speed: craft.speed,
		cruise: Math.max(craft.speed, tuning.speedFloor)
	};
}

/** The autopilot taking a Guardian or Battloid moving in at `velocity` (#2877, `machineComing`). */
export function engageMachine(
	craft: FlightState,
	velocity: Vec3,
	breach: Breach,
	tuning: AutopilotTuning
): Autopilot {
	const toHole = sub(breach.center, craft.position);
	const inward = scale(toHole, 1 / length(toHole));
	return {
		path: autopilotRoute(craft, breach, tuning, inward),
		travelled: 0,
		speed: length(velocity),
		cruise: tuning.speedFloor,
		machine: true
	};
}

/**
 * A Guardian or Battloid that crossed the portal wide of the cone (#2877):
 * straight on inside from where it is, folding, as the doors close.
 */
export function carryInside(
	craft: FlightState,
	velocity: Vec3,
	breach: Breach,
	tuning: AutopilotTuning
): Autopilot {
	const inward = scale(breach.normal, -1);
	return {
		path: sampledPath([craft.position, add(craft.position, scale(inward, tuning.inside))]),
		travelled: 0,
		speed: Math.max(0, dot(velocity, inward)),
		cruise: tuning.speedFloor,
		machine: true
	};
}

/** One fixed step along the route. The player's intent is not an input. */
export function stepAutopilot(
	autopilot: Autopilot,
	craft: FlightState,
	dtMs: number,
	tuning: AutopilotTuning,
	/** Still folding back to Fighter (#2877): it holds a walk's pace until it is one. */
	folding = false
): { autopilot: Autopilot; craft: FlightState } {
	const { path } = autopilot;
	const cruise = folding ? Math.max(autopilot.speed, tuning.foldFloor) : autopilot.cruise;
	// A slow craft gathers speed: a jump to the floor in one step would be a lurch.
	const speed = approach(autopilot.speed, cruise, dtMs, tuning.rampSeconds);
	const travelled = autopilot.travelled + (speed * dtMs) / 1000;
	const along = clamp(travelled, 0, path.total);
	const heading = tangentAt(path, along);
	const position = add(pointAt(path, along), scale(heading, travelled - along));
	// The nose follows the route exactly (no crabbing round a tight curve): the
	// smallest turn that puts it there. The route leaves along the craft's nose,
	// so the first step barely turns it. The roll is eased level, not snapped.
	if (autopilot.machine) {
		const turned = 1 - decay(dtMs, tuning.turnSeconds);
		const orientation = normalizeQuat(slerp(craft.orientation, lookRotation(heading), turned));
		return {
			autopilot: { ...autopilot, travelled, speed },
			craft: { position, orientation, speed }
		};
	}
	const aligned = multiply(arc(forwardOf(craft), heading), craft.orientation);
	const orientation = normalizeQuat(
		slerp(aligned, lookRotation(heading), 1 - decay(dtMs, tuning.levelSeconds))
	);
	return {
		autopilot: { ...autopilot, travelled, speed },
		craft: { position, orientation, speed }
	};
}

/** The shortest rotation taking unit vector `from` onto unit vector `to`. */
function arc(from: Vec3, to: Vec3): Quat {
	const d = dot(from, to);
	if (d < -0.999999) {
		// Opposite: half a turn about any axis square to both.
		const axis =
			Math.abs(from.x) < 0.9
				? cross(from, { x: 1, y: 0, z: 0 })
				: cross(from, { x: 0, y: 1, z: 0 });
		const n = length(axis);
		return { x: axis.x / n, y: axis.y / n, z: axis.z / n, w: 0 };
	}
	const c = cross(from, to);
	return normalizeQuat({ x: c.x, y: c.y, z: c.z, w: 1 + d });
}

/** A craft that crossed under its own control, with the doors on: it coasts on in. */
export function coast(craft: FlightState, dtMs: number): FlightState {
	return {
		...craft,
		position: add(craft.position, scale(forwardOf(craft), (craft.speed * dtMs) / 1000))
	};
}
