import { rotateVector, type FlightState, type Quat, type Vec3 } from '../flight/model';
import { sweep, type Box } from './proxy';

/**
 * Hitting the SDF-1 is a graze: the craft is pushed back to the surface and
 * slides along it, never stopped, slowed or reset (thin-slice spec, "Failure").
 * Every value here is a starting guess, to be dialled in by feel.
 */
export interface GrazeTuning {
	/** Collision sphere around the fighter, in metres. VF-1 span is about 14.8 m. */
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

export type Graze = (previous: FlightState, next: FlightState, dtMs: number) => GrazeResult;

function dot(a: Vec3, b: Vec3) {
	return a.x * b.x + a.y * b.y + a.z * b.z;
}

function multiply(a: Quat, b: Quat): Quat {
	return {
		x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
		y: a.w * b.y + a.y * b.w + a.z * b.x - a.x * b.z,
		z: a.w * b.z + a.z * b.w + a.x * b.y - a.y * b.x,
		w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z
	};
}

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
	if (Math.hypot(goal.x, goal.y, goal.z) < 1e-3) {
		goal = along(rotateVector(orientation, { x: 0, y: 1, z: 0 }), normal);
	}
	const length = Math.hypot(goal.x, goal.y, goal.z);
	if (length === 0) return orientation;
	goal = { x: goal.x / length, y: goal.y / length, z: goal.z / length };
	const axis = {
		x: forward.y * goal.z - forward.z * goal.y,
		y: forward.z * goal.x - forward.x * goal.z,
		z: forward.x * goal.y - forward.y * goal.x
	};
	const sine = Math.hypot(axis.x, axis.y, axis.z);
	if (sine < 1e-9) return orientation;
	const angle = Math.min(Math.atan2(sine, dot(forward, goal)), maxAngle);
	const s = Math.sin(angle / 2) / sine;
	const turn = { x: axis.x * s, y: axis.y * s, z: axis.z * s, w: Math.cos(angle / 2) };
	const q = multiply(turn, orientation);
	const n = Math.hypot(q.x, q.y, q.z, q.w);
	return { x: q.x / n, y: q.y / n, z: q.z / n, w: q.w / n };
}

/**
 * Resolves one flight step against the proxies. Call after the flight model
 * with the state before and after its step.
 */
export function createGraze(proxies: readonly Box[], tuning: GrazeTuning): Graze {
	return (previous, next, dtMs) => {
		const result = sweep(proxies, previous.position, next.position, tuning.radius);
		if (!result.normal) return { state: next, contact: null };
		const normal = result.normal;
		const forward = rotateVector(next.orientation, { x: 0, y: 0, z: 1 });
		const maxAngle = (tuning.deflectRate * Math.PI * dtMs) / 180000;
		return {
			state: {
				position: result.position,
				orientation: deflect(next.orientation, normal, maxAngle),
				speed: next.speed
			},
			contact: {
				point: {
					x: result.position.x - normal.x * tuning.radius,
					y: result.position.y - normal.y * tuning.radius,
					z: result.position.z - normal.z * tuning.radius
				},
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
