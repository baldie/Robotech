import type { InputIntent } from '../input/intent';

export interface Vec3 {
	x: number;
	y: number;
	z: number;
}

/** Unit quaternion rotating craft-space vectors into world space. */
export interface Quat extends Vec3 {
	w: number;
}

export interface FlightState {
	position: Vec3;
	orientation: Quat;
	speed: number;
}

export type FlightModel = (state: FlightState, intent: InputIntent, dtMs: number) => FlightState;

/** Rotation rates in degrees/second, speeds in metres/second and response time in seconds. */
export interface FlightTuning {
	pitchRate: number;
	yawRate: number;
	rollRate: number;
	minSpeed: number;
	maxSpeed: number;
	boostSpeed: number;
	response: number;
}

export const defaultTuning: FlightTuning = {
	pitchRate: 90,
	yawRate: 75,
	rollRate: 180,
	minSpeed: 40,
	maxSpeed: 200,
	boostSpeed: 320,
	response: 0.2
};

export function rotateVector(q: Quat, v: Vec3): Vec3 {
	// q * v * conjugate(q), expanded for a unit quaternion.
	const tx = 2 * (q.y * v.z - q.z * v.y);
	const ty = 2 * (q.z * v.x - q.x * v.z);
	const tz = 2 * (q.x * v.y - q.y * v.x);
	return {
		x: v.x + q.w * tx + q.y * tz - q.z * ty,
		y: v.y + q.w * ty + q.z * tx - q.x * tz,
		z: v.z + q.w * tz + q.x * ty - q.y * tx
	};
}
