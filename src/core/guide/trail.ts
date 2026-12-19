/**
 * The intruder's wake (#226): breadcrumbs it drops as it flies, each fading
 * over `TRAIL.lifeMs`. Drawn as a glowing ribbon (render/guide/trail), it
 * hangs in the air after the intruder has gone, so a player who loses sight
 * of it can still see which way it went: a scent, not a signpost.
 *
 * A fixed ring of crumbs, allocated once: nothing is allocated per step.
 * Engine-free; main.ts lays it on the fixed tick (`layWake`, after each
 * `stepRun`) from the lead's stepped position and the run clock; the view
 * only reads it.
 *
 * Taste call (taste:colour-lighting): the life and spacing are guesses.
 */
import type { Lead } from './lead';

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
	/** Crumbs in the ring, newest to oldest, alive or not: they expire by time, read with `liveCrumbs`. */
	count: number;
	/** Ring slots: 1 where that crumb begins a wake (#1475); the one after it in the ring is an earlier flight's, not joined to it. */
	readonly starts: Uint8Array;
	/** The foe is laying crumbs now (airborne and flying); false, the wake only tails off (#1475). */
	laying: boolean;
	/** The next crumb begins a fresh wake: set when the foe is grounded, so a take-off is not joined to the last flight. */
	fresh: boolean;
	/** The `id` of the lead foe that last stepped the wake, or null: an escort promoted to lead starts a fresh wake (#2095). */
	foe: number | null;
}

export function createTrail(capacity: number = TRAIL.capacity): Trail {
	return {
		data: new Float64Array(capacity * 4),
		capacity,
		head: -1,
		count: 0,
		starts: new Uint8Array(capacity),
		laying: false,
		fresh: true,
		foe: null
	};
}

/** Forgets every crumb: a replay, or the intruder gone. */
export function clearTrail(trail: Trail): void {
	trail.head = -1;
	trail.count = 0;
	trail.laying = false;
	trail.fresh = true;
	trail.foe = null;
}

/** Drops a crumb at `x, y, z` at time `now` (ms) if the last one is `spacing` behind. */
export function dropCrumb(trail: Trail, x: number, y: number, z: number, now: number): void {
	if (trail.count > 0 && now < crumbTime(trail, 0)) clearTrail(trail);
	const d = trail.data;
	if (trail.count > 0 && !trail.fresh) {
		const i = trail.head * 4;
		if (Math.hypot(x - d[i]!, y - d[i + 1]!, z - d[i + 2]!) < TRAIL.spacing) return;
	}
	trail.head = (trail.head + 1) % trail.capacity;
	trail.starts[trail.head] = trail.fresh ? 1 : 0;
	trail.fresh = false;
	const i = trail.head * 4;
	d[i] = x;
	d[i + 1] = y;
	d[i + 2] = z;
	d[i + 3] = now;
	trail.count = Math.min(trail.count + 1, trail.capacity);
}

/**
 * Whether a foe is airborne and flying (#1475): hovering or flying low still
 * counts, and so does a descent until touchdown. Feet on the ground does not:
 * a walker on its legs or hopping, the boss walking or standing
 * (core/foes/bossMoves `afoot`), a raid's landed hold (core/waves `landed`).
 * A walker off its legs, flying up to join the grid (guide/roam `aloft`), flies.
 */
export function leadFlying(foe: Lead): boolean {
	if (foe.boss?.feet === 'afoot') return false;
	if (foe.drop?.stage === 'landed') return false;
	const legs = foe.walker;
	if (legs && !legs.hovering && !(legs.aloft && !legs.grounded)) return false;
	return true;
}

/**
 * One fixed step of the wake (#1475): a crumb at `x, y, z` while `foe` flies;
 * grounded, none, and the crumbs already laid fade as they do. The next
 * take-off begins a fresh wake; the last flight's crumbs stay in the ring and
 * fade out by time beside it.
 */
export function layWake(
	trail: Trail,
	foe: Lead,
	x: number,
	y: number,
	z: number,
	now: number
): void {
	// A new run restarts `now` at 0: clear crumbs from before the clock rewind (#2095).
	if (trail.count > 0 && now < crumbTime(trail, 0)) clearTrail(trail);
	if (foe.id !== undefined && trail.foe !== null && foe.id !== trail.foe) trail.fresh = true;
	trail.foe = foe.id ?? null;
	trail.laying = leadFlying(foe);
	if (trail.laying) dropCrumb(trail, x, y, z, now);
	else trail.fresh = true;
}

/** How many crumbs, newest first, are still alive at `now`. Reads only: the dead ones are overwritten as the ring turns. */
export function liveCrumbs(trail: Trail, now: number): number {
	let alive = 0;
	while (alive < trail.count) {
		const age = now - crumbTime(trail, alive);
		if (age < 0 || age >= TRAIL.lifeMs) break;
		alive++;
	}
	return alive;
}

/** Whether the `k`th newest crumb begins a wake: the next older one is an earlier flight's. */
export function beginsWake(trail: Trail, k: number): boolean {
	return trail.starts[slot(trail, k)] === 1;
}

/** Breaks drawn between flights (#1475); older flights past this many are left undrawn. */
export const WAKE_GAPS = 8;

/**
 * The ribbon's centre line (#1475), for render/guide/trail: x, y, z and fade
 * (0-1) per point into `line`, from `head` back through the live crumbs;
 * returns the points written. Where a crumb begins a wake, two hidden points
 * (fade 0) bridge to the earlier flight, sitting on the ends they join, so no
 * visible strip joins two flights. `line` holds `capacity + 1 + 2 * WAKE_GAPS` points.
 */
export function wakeLine(
	trail: Trail,
	head: { x: number; y: number; z: number },
	now: number,
	line: Float64Array
): number {
	const crumbs = liveCrumbs(trail, now);
	const d = trail.data;
	line[0] = head.x;
	line[1] = head.y;
	line[2] = head.z;
	line[3] = 1;
	let n = 1;
	let gaps = 0;
	const put = (i: number, fade: number) => {
		const o = n * 4;
		line[o] = d[i]!;
		line[o + 1] = d[i + 1]!;
		line[o + 2] = d[i + 2]!;
		line[o + 3] = fade;
		n++;
	};
	for (let k = 0; k < crumbs; k++) {
		const i = slot(trail, k) * 4;
		put(i, crumbFade(now - d[i + 3]!));
		if (k + 1 < crumbs && beginsWake(trail, k)) {
			if (gaps === WAKE_GAPS) break;
			gaps++;
			put(i, 0);
			put(slot(trail, k + 1) * 4, 0);
		}
	}
	return n;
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
