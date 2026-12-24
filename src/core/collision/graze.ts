import type { FlightState } from '../flight/model';
import {
	cross,
	dot,
	length,
	multiply,
	normalizeQuat,
	rotateVector,
	type Quat,
	type Vec3
} from '../math';
import { nearBoxes } from './near';
import { bounds, clearOf, shapeReach, sweep, sweepShape, type Box, type Shape } from './proxy';

/**
 * Hitting the SDF-1 is a graze: the craft is pushed back to the surface and
 * slides along it, never stopped, slowed or reset (thin-slice spec, "Failure").
 * Every value here is a starting guess, to be dialled in by feel.
 */
export interface GrazeTuning {
	/**
	 * Collision sphere around the craft, in metres. VF-1 span is about 14.8 m.
	 * Guardian and Battloid collide in it; the fighter, in its own shape
	 * (#721, core/collision/fighterShape), unless `?fighterbox=old`.
	 */
	radius: number;
	/** How fast the nose is swung off the hull while in contact, degrees/second. */
	deflectRate: number;
	/** Camera shake per m/s of speed into the hull, in metres of aim offset. */
	shakePerSpeed: number;
	/** Shake while merely scraping, however shallow the angle. */
	scrapeShake: number;
	maxShake: number;
	/** Seconds for the shake to fall to 1/e. */
	shakeDecay: number;
}

export const defaultGrazeTuning: GrazeTuning = {
	radius: 7,
	deflectRate: 360,
	shakePerSpeed: 0.008,
	scrapeShake: 0.25,
	maxShake: 2,
	shakeDecay: 0.22
};

export interface Contact {
	/** Where the sphere touched the hull. */
	point: Vec3;
	/** Unit surface normal, away from the hull. */
	normal: Vec3;
	/** Speed into the hull at contact, in m/s: full speed head-on, near zero glancing. */
	impactSpeed: number;
}

export interface GrazeResult {
	state: FlightState;
	contact: Contact | null;
}

/**
 * One flight step against the hull or the city. `shape` is the body that
 * collides (#721, the fighter's balls); without it, the sphere of `radius`.
 */
export type Graze = (
	previous: FlightState,
	next: FlightState,
	dtMs: number,
	shape?: Shape | null
) => GrazeResult;

function along(v: Vec3, n: Vec3): Vec3 {
	const d = dot(v, n);
	return { x: v.x - d * n.x, y: v.y - d * n.y, z: v.z - d * n.z };
}

/**
 * Swings the nose toward the hull's surface plane by at most `maxAngle`,
 * rotating in world space so the craft keeps its bank relative to the turn.
 */
function deflect(orientation: Quat, normal: Vec3, maxAngle: number): Quat {
	const forward = rotateVector(orientation, { x: 0, y: 0, z: 1 });
	if (dot(forward, normal) >= 0) return orientation;
	let goal = along(forward, normal);
	// Head-on there is no along-hull direction to prefer: pull up, as a pilot would.
	if (length(goal) < 1e-3) {
		goal = along(rotateVector(orientation, { x: 0, y: 1, z: 0 }), normal);
	}
	const size = length(goal);
	if (size === 0) return orientation;
	goal = { x: goal.x / size, y: goal.y / size, z: goal.z / size };
	const axis = cross(forward, goal);
	const sine = length(axis);
	if (sine < 1e-9) return orientation;
	const angle = Math.min(Math.atan2(sine, dot(forward, goal)), maxAngle);
	const s = Math.sin(angle / 2) / sine;
	const turn = { x: axis.x * s, y: axis.y * s, z: axis.z * s, w: Math.cos(angle / 2) };
	return normalizeQuat(multiply(turn, orientation));
}

/**
 * Resolves one flight step against the proxies. Call after the flight model
 * with the state before and after its step. A set with cut boxes in it is a
 * hull, thousands of plates that never move, so it is read off a grid
 * (collision/near); any other is small, or has boxes that move in place.
 */
export function createGraze(all: readonly Box[], tuning: GrazeTuning): Graze {
	const near = all.some((b) => b.cuts) ? nearBoxes(all) : null;
	const around = bounds(all);
	return (previous, next, dtMs, shape) => {
		const reach = shape ? shapeReach(shape) : tuning.radius;
		if (clearOf(around, previous.position, next.position, reach)) {
			return { state: next, contact: null };
		}
		const proxies = near ? near(previous.position, next.position, reach) : all;
		let position: Vec3;
		let normal: Vec3;
		let point: Vec3;
		if (shape) {
			const result = sweepShape(proxies, previous.position, next.position, next.orientation, shape);
			if (!result.normal || !result.touch) return { state: next, contact: null };
			position = result.position;
			normal = result.normal;
			point = result.touch;
		} else {
			const result = sweep(proxies, previous.position, next.position, tuning.radius);
			if (!result.normal) return { state: next, contact: null };
			position = result.position;
			normal = result.normal;
			point = {
				x: position.x - normal.x * tuning.radius,
				y: position.y - normal.y * tuning.radius,
				z: position.z - normal.z * tuning.radius
			};
		}
		const forward = rotateVector(next.orientation, { x: 0, y: 0, z: 1 });
		const maxAngle = (tuning.deflectRate * Math.PI * dtMs) / 180000;
		return {
			state: {
				position,
				orientation: deflect(next.orientation, normal, maxAngle),
				speed: next.speed
			},
			contact: {
				point,
				normal,
				impactSpeed: Math.max(0, -dot(forward, normal)) * next.speed
			}
		};
	};
}

/** Camera shake amplitude for a contact, in metres of aim offset. */
export function shakeFor(contact: Contact, tuning: GrazeTuning): number {
	return Math.min(tuning.maxShake, tuning.scrapeShake + contact.impactSpeed * tuning.shakePerSpeed);
}
