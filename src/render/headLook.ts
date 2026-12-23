/**
 * The Battloid's head follows the player's aim (#2603; David on #2584: "The
 * battloid head should follow the players cursor"). View only: main.ts reads
 * where the reticle's line lands, render/transform turns the head's pieces
 * about the neck. No rule reads it, and the head lasers still do not fire.
 */
import type { Vec3 } from '../core/math';

const RAD = Math.PI / 180;

/** What a neck can do, and how quickly it does it: seen and kept by David on 2026-12-22 (silhouettes, #2669). */
export const HEAD_LOOK = {
	/** Radians either side of the body's facing. */
	yaw: 70 * RAD,
	/**
	 * Radians up and down from level. Further up lifts the foot of the neck out
	 * of the collar; further down puts the chin through the chest. Measured on
	 * the baked battloid asset (./transform.head.test).
	 */
	up: 22 * RAD,
	down: 10 * RAD,
	/** Seconds: quicker than the body's turn (core/gun/aim `bodyTau`, 0.12), so the head leads. */
	tau: 0.08,
	/** This close (radians) it is there: the pose holds still, not creeping for ever. */
	there: 0.0005,
	/**
	 * Metres down the aim's line, from the eye behind the machine, that the
	 * looked-at point is at least: well past the head, so a wall or a street
	 * close by never swings it round behind.
	 */
	nearest: 40
} as const;

/** A turn of the head off level and straight ahead, radians: plus `yaw` right, plus `pitch` up. */
export interface HeadTurn {
	readonly yaw: number;
	readonly pitch: number;
}

export const AHEAD: HeadTurn = { yaw: 0, pitch: 0 };

/** What render/scene is told each frame: the point to face (null: straight ahead), and the time gone by. */
export interface HeadLook {
	readonly target: Vec3 | null;
	readonly dtMs: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * The turn that faces a point `right`, `up` and `ahead` of the neck, held at
 * the neck's limits past them.
 */
export function headTurnTo(right: number, up: number, ahead: number): HeadTurn {
	const flat = Math.hypot(right, ahead);
	if (flat < 1e-6 && Math.abs(up) < 1e-6) return AHEAD;
	return {
		yaw: clamp(Math.atan2(right, ahead), -HEAD_LOOK.yaw, HEAD_LOOK.yaw),
		pitch: clamp(Math.atan2(up, flat), -HEAD_LOOK.down, HEAD_LOOK.up)
	};
}

/** The head eased toward `to` over `dtMs`: never past it, and there exactly once close. */
export function easeHead(from: HeadTurn, to: HeadTurn, dtMs: number): HeadTurn {
	const k = -Math.expm1(-Math.max(0, dtMs) / 1000 / HEAD_LOOK.tau);
	if (k === 0) return from;
	const yaw = from.yaw + (to.yaw - from.yaw) * k;
	const pitch = from.pitch + (to.pitch - from.pitch) * k;
	return Math.hypot(to.yaw - yaw, to.pitch - pitch) < HEAD_LOOK.there ? to : { yaw, pitch };
}

/** The point the aim's line lands on: `hit` metres along it, or `far` with nothing hit, never too near. */
export function lookPoint(
	line: { readonly origin: Vec3; readonly direction: Vec3 },
	hit: number | null,
	far: number
): Vec3 {
	const d = Math.max(HEAD_LOOK.nearest, hit ?? far);
	const { origin: o, direction: v } = line;
	return { x: o.x + v.x * d, y: o.y + v.y * d, z: o.z + v.z * d };
}

/** `?headlook=off` (#2603, standard since #2669): `view`, the kill switch: the head stays square on the body. */
export function pickHeadLook(search: string): boolean {
	const raw = new URLSearchParams(search).get('headlook')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
