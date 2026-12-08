import type { Vec3 } from '../math';
import type { ChaseView } from './chase';

/**
 * A free-flying debug eye (#217): walk-speed, no collision, for looking round
 * a building's inside before anything can walk there. Yaw 0 looks down +z,
 * positive yaw turns toward +x; pitch up is positive.
 */
export interface FreeEye {
	readonly position: Vec3;
	readonly yaw: number;
	readonly pitch: number;
}

/** What is held this frame: each axis -1 to 1; `turn`/`tilt` in radians to add. */
export interface FreeIntent {
	readonly forward: number;
	readonly right: number;
	readonly up: number;
	readonly turn: number;
	readonly tilt: number;
	readonly fast: boolean;
}

/** Metres a second: a brisk walk, and a run with the fast key. */
export const FREE_SPEED = { walk: 4, fast: 14 } as const;
const PITCH_LIMIT = 1.45;

export function freeEyeLooking(eye: Vec3, target: Vec3): FreeEye {
	const dx = target.x - eye.x,
		dy = target.y - eye.y,
		dz = target.z - eye.z;
	return {
		position: { ...eye },
		yaw: Math.atan2(dx, dz),
		pitch: Math.atan2(dy, Math.hypot(dx, dz))
	};
}

export function stepFreeEye(eye: FreeEye, intent: FreeIntent, dtMs: number): FreeEye {
	const yaw = eye.yaw + intent.turn;
	const pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, eye.pitch + intent.tilt));
	const d = ((intent.fast ? FREE_SPEED.fast : FREE_SPEED.walk) * dtMs) / 1000;
	const f = {
		x: Math.sin(yaw) * Math.cos(pitch),
		y: Math.sin(pitch),
		z: Math.cos(yaw) * Math.cos(pitch)
	};
	const r = { x: Math.cos(yaw), z: -Math.sin(yaw) };
	const p = eye.position;
	return {
		yaw,
		pitch,
		position: {
			x: p.x + (f.x * intent.forward + r.x * intent.right) * d,
			y: p.y + (f.y * intent.forward + intent.up) * d,
			z: p.z + (f.z * intent.forward + r.z * intent.right) * d
		}
	};
}

export function freeView(eye: FreeEye): ChaseView {
	const { yaw, pitch, position: p } = eye;
	const f = {
		x: Math.sin(yaw) * Math.cos(pitch),
		y: Math.sin(pitch),
		z: Math.cos(yaw) * Math.cos(pitch)
	};
	// Yaw about +y, then pitch about the eye's own x (a positive pitch looks up).
	const cy = Math.cos(yaw / 2),
		sy = Math.sin(yaw / 2),
		cp = Math.cos(-pitch / 2),
		sp = Math.sin(-pitch / 2);
	return {
		eye: { ...p },
		target: { x: p.x + f.x, y: p.y + f.y, z: p.z + f.z },
		up: { x: 0, y: 1, z: 0 },
		boomOrientation: { x: cy * sp, y: sy * cp, z: -sy * sp, w: cy * cp }
	};
}
