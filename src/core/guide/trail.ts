/**
 * The intruder's wake (#226): breadcrumbs it drops as it flies, each fading
 * over `TRAIL.lifeMs`. Drawn as a glowing ribbon (render/guide/trail), it
 * hangs in the air after the intruder has gone, so a player who loses sight
 * of it can still see which way it went: a scent, not a signpost.
 *
 * A fixed ring of crumbs, allocated once: nothing is allocated per frame.
 * Engine-free; main.ts feeds it the intruder's drawn position each frame.
 *
 * Taste call (taste:colour-lighting): the life and spacing are guesses.
 */
export const TRAIL = {
	/** How long a crumb lasts, ms. */
	lifeMs: 7000,
	/** A new crumb once the intruder is this far from the last one, metres. */
	spacing: 12,
	/** Crumbs kept: at 210 m/s for 7 s, about 123 of them. */
	capacity: 128
} as const;

export interface Trail {
	/** x, y, z, time for each crumb, as a ring. */
	readonly data: Float64Array;
	readonly capacity: number;
	/** Index of the newest crumb. */
	head: number;
	/** Crumbs in the ring, newest to oldest, alive or not. */
	count: number;
}

export function createTrail(capacity: number = TRAIL.capacity): Trail {
	return { data: new Float64Array(capacity * 4), capacity, head: -1, count: 0 };
}

/** Forgets every crumb: a replay, or the intruder gone. */
export function clearTrail(trail: Trail): void {
	trail.head = -1;
	trail.count = 0;
}

/** Drops a crumb at `x, y, z` at time `now` (ms) if the last one is `spacing` behind. */
export function dropCrumb(trail: Trail, x: number, y: number, z: number, now: number): void {
	const d = trail.data;
	if (trail.count > 0) {
		const i = trail.head * 4;
		if (Math.hypot(x - d[i]!, y - d[i + 1]!, z - d[i + 2]!) < TRAIL.spacing) return;
	}
	trail.head = (trail.head + 1) % trail.capacity;
	const i = trail.head * 4;
	d[i] = x;
	d[i + 1] = y;
	d[i + 2] = z;
	d[i + 3] = now;
	trail.count = Math.min(trail.count + 1, trail.capacity);
}

/** How many crumbs, newest first, are still alive at `now`; expired ones are let go. */
export function liveCrumbs(trail: Trail, now: number): number {
	let alive = 0;
	while (alive < trail.count && now - crumbTime(trail, alive) < TRAIL.lifeMs) alive++;
	trail.count = alive;
	return alive;
}

/** The ring index of the `k`th newest crumb. */
const slot = (trail: Trail, k: number) =>
	(((trail.head - k) % trail.capacity) + trail.capacity) % trail.capacity;

export function crumbTime(trail: Trail, k: number): number {
	return trail.data[slot(trail, k) * 4 + 3]!;
}

/** Writes the `k`th newest crumb's position into `out` (x, y, z). */
export function crumbAt(trail: Trail, k: number, out: { x: number; y: number; z: number }): void {
	const i = slot(trail, k) * 4;
	out.x = trail.data[i]!;
	out.y = trail.data[i + 1]!;
	out.z = trail.data[i + 2]!;
}

/** 0-1: how strong a crumb `ageMs` old shows. Eases out, so the tail thins away. */
export function crumbFade(ageMs: number): number {
	const t = 1 - ageMs / TRAIL.lifeMs;
	return t <= 0 ? 0 : t >= 1 ? 1 : t * t;
}
