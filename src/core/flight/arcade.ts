import { add, approach, multiply, normalizeQuat, rotateVector, type Quat } from '../math';
import type { FlightModel, FlightTuning } from './model';

function rotateLocal(q: Quat, x: number, y: number, z: number): Quat {
	// The rotation vector is in body space, so the increment multiplies on the right.
	const angle = Math.hypot(x, y, z);
	if (angle === 0) return q;
	const scale = Math.sin(angle / 2) / angle;
	const turn = { x: x * scale, y: y * scale, z: z * scale, w: Math.cos(angle / 2) };
	return normalizeQuat(multiply(q, turn));
}

export function createArcadeModel(tuning: FlightTuning): FlightModel {
	return (state, intent, dtMs) => {
		const dt = dtMs / 1000;
		const radiansPerRate = (dt * Math.PI) / 180;
		const orientation = rotateLocal(
			state.orientation,
			-intent.pitch * tuning.pitchRate * radiansPerRate,
			intent.yaw * tuning.yawRate * radiansPerRate,
			-intent.roll * tuning.rollRate * radiansPerRate
		);
		const base = intent.boost
			? tuning.boostSpeed
			: tuning.minSpeed + intent.throttle * (tuning.maxSpeed - tuning.minSpeed);
		const target = intent.speedBonus ? base * (1 + intent.speedBonus) : base;
		const speed = approach(state.speed, target, dtMs, tuning.response);
		const travel = rotateVector(orientation, { x: 0, y: 0, z: speed * dt });
		return {
			orientation,
			speed,
			position: add(state.position, travel)
		};
	};
}
