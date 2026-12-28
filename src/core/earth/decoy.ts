/**
 * The decoy (#2900; the design is #2746): a cell of Protoculture off the belt
 * (#3436), or a pod in hand, cracked and thrown, that the Invid feel as they feel a running engine (./feel). David:
 * "if you carry it back, then you might be able to like throw it for decoy
 * purposes." And: "you can hold down F to throw a decoy. That way you don't
 * accidentally tap the button and you've lost all your protoculture."
 *
 * It breaks open on the first thing it strikes, and calls from there: on its
 * way it is silent, so nothing says where it was thrown from. Nobody is told
 * to walk to it (Decision 0021): it is one more pulse, and what an Invid makes
 * of it is its own (./scout). What it does to a run is ./decoyStep's.
 *
 * Engine-free, nothing random. Every number is Scout's pick or the builder's
 * guess (taste:pacing), not yet seen by David.
 */
import { raycast, sweep, type Box } from '../collision/proxy';
import type { Vec3 } from '../math';
import type { FootSurroundings } from '../onfoot/exit';

export const DECOY = {
	/** It leaves the hand at this (m/s), this much over the look (radians). */
	speed: 15,
	loft: 0.3,
	gravity: 9.8,
	/** Its size as what it strikes meets it (m). */
	radius: 0.06,
	/** What a bounce keeps of its speed off a face, and along it; slower than `rest` (m/s) on the flat, it lies still. */
	bounce: 0.3,
	skid: 0.55,
	rest: 0.9,
	/** In the air longer than this (ms), it fell out of the world. */
	lostMs: 8000,
	/** It calls this long once cracked (ms). */
	callMs: 10_000,
	/** No throw this near the Cyclone's side (m): there a hold is a press that came too early to fill the tank. */
	bike: 3,
	/** ...nor within reach of a ripe Flower of Life and this much more (m): there it is a pull that missed (#3436). */
	flower: 1.2
} as const;

export type DecoyTuning = { readonly [K in keyof typeof DECOY]: number };

/** One thrown. */
export interface ThrownCell {
	readonly id: number;
	/** Its foot, and where that was a step back, to draw it between steps. */
	readonly at: Vec3;
	readonly before: Vec3;
	readonly yaw: number;
	/** m/s, while it is in the air; absent once it lies still. */
	readonly v?: Vec3;
	/** The run's clock (ms) as it left the hand, and as it first struck something: cracked, it calls from then. */
	readonly thrownAt: number;
	readonly crackedAt?: number;
	/** A pod off a Flower of Life (#3227), and how many times as long as a canister it calls for. */
	readonly pod?: number;
}

/** How long it calls for once cracked (ms). */
export const callsFor = (c: ThrownCell, t: DecoyTuning = DECOY): number => t.callMs * (c.pod ?? 1);

/** Whether the Invid can feel it now. */
export const calling = (c: ThrownCell, clock: number, t: DecoyTuning = DECOY): boolean =>
	c.crackedAt !== undefined && clock - c.crackedAt < callsFor(c, t);

/** How fast it leaves the hand, thrown along the look `yaw` and `pitch`. */
export function throwSpeed(yaw: number, pitch: number, t: DecoyTuning = DECOY): Vec3 {
	// Up over the look, and never back over the thrower's head.
	const up = Math.min(Math.PI / 2, pitch + t.loft);
	const flat = Math.cos(up) * t.speed;
	return { x: Math.sin(yaw) * flat, y: Math.sin(up) * t.speed, z: Math.cos(yaw) * flat };
}

/** One step of it through `world`, `bodies` in its way too. Null: it fell out of the world. */
export function flyCell(
	c: ThrownCell,
	world: FootSurroundings,
	bodies: readonly Box[],
	clock: number,
	dtMs: number,
	t: DecoyTuning = DECOY
): ThrownCell | null {
	if (!c.v) return c;
	if (clock - c.thrownAt > t.lostMs) return null;
	const dt = dtMs / 1000;
	const v = { ...c.v, y: c.v.y - t.gravity * dt };
	// Its middle; `at` is its foot.
	const from = { ...c.at, y: c.at.y + t.radius };
	const to = { x: from.x + v.x * dt, y: from.y + v.y * dt, z: from.z + v.z * dt };
	const reach = t.speed * dt + 0.5;
	const boxes = [
		...world.near(
			from.x,
			from.z,
			reach,
			Math.min(from.y, to.y) - 0.5,
			Math.max(from.y, to.y) + 0.5
		),
		...bodies
	];
	const { position, normal: n } = sweep(boxes, from, to, t.radius);
	const at = { ...position, y: position.y - t.radius };
	if (!n) return { ...c, before: c.at, at, v };
	const into = v.x * n.x + v.y * n.y + v.z * n.z;
	const off = into < 0 ? -(1 + t.bounce) * into : 0;
	const along = (a: 'x' | 'y' | 'z') => {
		const flat = v[a] - into * n[a];
		return flat * t.skid + (into + off) * n[a];
	};
	const next = { x: along('x'), y: along('y'), z: along('z') };
	const crackedAt = c.crackedAt ?? clock;
	const down = { x: 0, y: -1, z: 0 };
	const lies =
		Math.hypot(next.x, next.y, next.z) < t.rest &&
		raycast(boxes, position, down, t.radius + 0.05) !== null;
	const { v: _was, ...rest } = c;
	void _was;
	return { ...rest, at, before: c.at, ...(lies ? {} : { v: next }), crackedAt };
}
