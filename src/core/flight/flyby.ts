import { rotateVector, type Vec3 } from '../math';
import type { Box } from '../collision/proxy';
import type { FlightState } from './model';

/**
 * The fly-by (#1382): the fighter going fast past a building's side, a few
 * metres off its wall. Decided on the fixed tick from core state (the craft
 * and the biome's building boxes); the RunStep says `flyby` once per pass and
 * the whoosh only answers it (src/ui/engineAudio `flyby`).
 *
 * One pass is one whoosh: once it fires, the craft must leave the wall
 * (`FLYBY.leave` m off it) before the next can, so hugging a long wall or
 * running a street of shopfronts sounds once; and never two closer than
 * `FLYBY.cooldownMs`, so slaloming through a block does not machine-gun it.
 *
 * Taste call (taste:audio): every number below is a guess, cheap to change.
 * Engine-free.
 */
export const FLYBY = {
	/**
	 * m/s the craft must be doing. The fighter runs 40 to 200 m/s, 120 at the
	 * default half throttle (core/flight/model), 320 boosting: this is above
	 * the cruise, so a fly-by is something done on purpose.
	 */
	minSpeed: 140,
	/** Metres from the craft's centre to a building's side that count as passing it. */
	reach: 14,
	/** Metres off every wall before the next pass can whoosh: one per wall, however long. */
	leave: 24,
	/** Never two fly-bys closer than this (ms of sim time). */
	cooldownMs: 1500
} as const;

export interface FlybyState {
	/** True once the craft is clear of every wall (`FLYBY.leave`): the next pass may sound. */
	readonly armed: boolean;
	/** Sim ms since the last fly-by; null before any (#1979: JSON-safe). */
	readonly sinceMs: number | null;
}

export const FLYBY_IDLE: FlybyState = { armed: true, sinceMs: null };

/** One pass this step: where the craft was, the point on the wall it passed, and how fast (m/s). */
export interface Flyby {
	readonly at: Vec3;
	readonly wall: Vec3;
	readonly speed: number;
}

/**
 * How far `p` is from the side of `b` on plan (m), and the nearest point of
 * that side; null when `p` is over the box's top or under its foot (a roof or
 * a basement is not its side) or inside it.
 */
export function sideDistance(b: Box, p: Vec3): { distance: number; wall: Vec3 } | null {
	const q = b.orientation;
	const inverse = { x: -q.x, y: -q.y, z: -q.z, w: q.w };
	const local = rotateVector(inverse, {
		x: p.x - b.center.x,
		y: p.y - b.center.y,
		z: p.z - b.center.z
	});
	if (Math.abs(local.y) > b.half.y) return null;
	const cx = Math.max(-b.half.x, Math.min(b.half.x, local.x));
	const cz = Math.max(-b.half.z, Math.min(b.half.z, local.z));
	const distance = Math.hypot(local.x - cx, local.z - cz);
	if (distance === 0) return null;
	const w = rotateVector(q, { x: cx, y: local.y, z: cz });
	return {
		distance,
		wall: { x: b.center.x + w.x, y: b.center.y + w.y, z: b.center.z + w.z }
	};
}

/** The nearest building side to `p` among `boxes`, or null if none is beside it. */
export function nearestSide(
	boxes: readonly Box[],
	p: Vec3
): { distance: number; wall: Vec3 } | null {
	let best: { distance: number; wall: Vec3 } | null = null;
	for (const b of boxes) {
		const side = sideDistance(b, p);
		if (side && (!best || side.distance < best.distance)) best = side;
	}
	return best;
}

/**
 * Advances the fly-by one fixed step of `dtMs`: `craft` where the step left
 * it, `flying` whether the player is flying the fighter (not Guardian, on foot,
 * driving or on the autopilot), and `walls` the building boxes near it (within
 * `FLYBY.leave`). Returns the next state and the pass, if this step made one.
 */
export function stepFlyby(
	state: FlybyState,
	craft: FlightState,
	flying: boolean,
	walls: readonly Box[],
	dtMs: number
): { state: FlybyState; pass: Flyby | null } {
	const sinceMs = state.sinceMs === null ? null : state.sinceMs + (dtMs > 0 ? dtMs : 0);
	const side = flying ? nearestSide(walls, craft.position) : null;
	const distance = side?.distance ?? Infinity;
	if (distance > FLYBY.leave) return { state: { armed: true, sinceMs }, pass: null };
	const fast = Number.isFinite(craft.speed) && craft.speed >= FLYBY.minSpeed;
	if (
		!side ||
		distance > FLYBY.reach ||
		!fast ||
		!state.armed ||
		(sinceMs ?? Infinity) < FLYBY.cooldownMs
	)
		return { state: { armed: state.armed, sinceMs }, pass: null };
	return {
		state: { armed: false, sinceMs: 0 },
		pass: { at: { ...craft.position }, wall: side.wall, speed: craft.speed }
	};
}
