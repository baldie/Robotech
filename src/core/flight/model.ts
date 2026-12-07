import type { InputIntent } from '../input/intent';
import type { Quat, Vec3 } from '../math';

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
