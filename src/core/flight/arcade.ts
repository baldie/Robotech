import { rotateVector, type FlightModel, type FlightTuning, type Quat } from './model';

function rotateLocal(q: Quat, x: number, y: number, z: number): Quat {
	// The rotation vector is in body space, so the increment multiplies on the right.
	const angle = Math.hypot(x, y, z);
	if (angle === 0) return q;
	const scale = Math.sin(angle / 2) / angle;
	const dx = x * scale;
	const dy = y * scale;
	const dz = z * scale;
	const dw = Math.cos(angle / 2);
	const rx = q.w * dx + q.x * dw + q.y * dz - q.z * dy;
	const ry = q.w * dy + q.y * dw + q.z * dx - q.x * dz;
	const rz = q.w * dz + q.z * dw + q.x * dy - q.y * dx;
	const rw = q.w * dw - q.x * dx - q.y * dy - q.z * dz;
	const length = Math.hypot(rx, ry, rz, rw);
	return { x: rx / length, y: ry / length, z: rz / length, w: rw / length };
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
		const target = intent.boost
			? tuning.boostSpeed
			: tuning.minSpeed + intent.throttle * (tuning.maxSpeed - tuning.minSpeed);
		const blend = tuning.response > 0 ? -Math.expm1(-dt / tuning.response) : 1;
		const speed = state.speed + (target - state.speed) * blend;
		const travel = rotateVector(orientation, { x: 0, y: 0, z: speed * dt });
		return {
			orientation,
			speed,
			position: {
				x: state.position.x + travel.x,
				y: state.position.y + travel.y,
				z: state.position.z + travel.z
			}
		};
	};
}
