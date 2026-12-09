/**
 * A wounded intruder's smoke (#390): puffs it leaves behind as it flies, each
 * billowing and fading over `life`. A fixed ring, allocated once; the oldest
 * puff is overwritten when the ring is full, so the cap is hard. Engine-free;
 * main.ts feeds it the intruder's drawn position each frame and
 * render/smoke draws it as one mesh, one draw call.
 *
 * Taste call (colour-lighting, pacing): spacing, life and size are guesses,
 * not yet seen by David.
 */
export interface SmokeTuning {
	/** Ms a puff hangs. */
	readonly lifeMs: number;
	/** A new puff once the source is this far (metres) from the last one. */
	readonly spacing: number;
	/** Puffs kept: the hard cap. */
	readonly capacity: number;
	/** Half-size, metres, fresh and fully grown. */
	readonly radius: readonly [number, number];
	/** Metres per second it drifts up. */
	readonly rise: number;
	/** A source standing still still smokes: a puff at least this often, ms. Absent: only by `spacing`. */
	readonly everyMs?: number;
}

export const SMOKE: SmokeTuning = {
	lifeMs: 2800,
	spacing: 12,
	capacity: 40,
	radius: [3, 11],
	rise: 4
};

/** Phones and weak GPUs: half the puffs, twice as far apart, so the trail is as long. */
export const SMOKE_LOW_POWER: SmokeTuning = { ...SMOKE, spacing: 24, capacity: 20 };

/**
 * The player's damaged hull (#441): the same smoke, a Veritech's size, and it
 * keeps smoking while it stands. Taste call (colour-lighting): a guess, not
 * yet seen by David.
 */
export const HULL_SMOKE: SmokeTuning = {
	lifeMs: 2200,
	spacing: 6,
	capacity: 40,
	radius: [1.2, 5],
	rise: 3,
	everyMs: 180
};

export const HULL_SMOKE_LOW_POWER: SmokeTuning = {
	...HULL_SMOKE,
	spacing: 12,
	capacity: 20,
	everyMs: 360
};

export interface Puffs {
	readonly tuning: SmokeTuning;
	/** x, y, z, born (ms), seed, per puff. */
	readonly data: Float64Array;
	/** Index of the newest puff; -1 when none. */
	head: number;
	count: number;
	/** Where the last puff was laid. */
	last: { x: number; y: number; z: number } | null;
	serial: number;
}

export const PUFF_FIELDS = 5;

export function createPuffs(tuning: SmokeTuning = SMOKE): Puffs {
	return {
		tuning,
		data: new Float64Array(tuning.capacity * PUFF_FIELDS),
		head: -1,
		count: 0,
		last: null,
		serial: 0
	};
}

export function clearPuffs(p: Puffs): void {
	p.head = -1;
	p.count = 0;
	p.last = null;
}

/**
 * Lays a puff at `at` if it is `spacing` from the last. Returns whether it did.
 * Emit every frame while the source is smoking; stop calling and the rest fade.
 */
export function emitPuff(p: Puffs, at: { x: number; y: number; z: number }, now: number): boolean {
	const l = p.last;
	const every = p.tuning.everyMs;
	const due =
		every !== undefined && p.count > 0 && now - p.data[p.head * PUFF_FIELDS + 3]! >= every;
	if (l && !due && Math.hypot(at.x - l.x, at.y - l.y, at.z - l.z) < p.tuning.spacing) return false;
	p.head = (p.head + 1) % p.tuning.capacity;
	const i = p.head * PUFF_FIELDS;
	p.data[i] = at.x;
	p.data[i + 1] = at.y;
	p.data[i + 2] = at.z;
	p.data[i + 3] = now;
	p.data[i + 4] = (p.serial++ * 2.399963) % (Math.PI * 2);
	p.count = Math.min(p.count + 1, p.tuning.capacity);
	p.last = { x: at.x, y: at.y, z: at.z };
	return true;
}

/** The ring index of the `k`th newest puff. */
export function puffSlot(p: Puffs, k: number): number {
	const c = p.tuning.capacity;
	return (((p.head - k) % c) + c) % c;
}

/** Puffs still alive at `now`, newest first; the expired are let go. */
export function livePuffs(p: Puffs, now: number): number {
	let alive = 0;
	while (alive < p.count && now - p.data[puffSlot(p, alive) * PUFF_FIELDS + 3]! < p.tuning.lifeMs) {
		alive++;
	}
	p.count = alive;
	return alive;
}

/** 0-1 through its life. */
export const puffAge = (t: SmokeTuning, ageMs: number) =>
	Math.min(1, Math.max(0, ageMs / t.lifeMs));

/** Half-size at age `a` (0-1): billows fast, then slowly. */
export function puffRadius(t: SmokeTuning, a: number): number {
	const grow = 1 - (1 - a) * (1 - a);
	return t.radius[0] + (t.radius[1] - t.radius[0]) * grow;
}

/** Opacity at age `a`: solid for a third of its life, then gone. */
export function puffAlpha(a: number): number {
	return a < 0.3 ? 1 : Math.max(0, 1 - (a - 0.3) / 0.7);
}

/**
 * Whether the intruder should be trailing smoke: wounded, still drawn, and the
 * run not ended. Wholly inside the SDF-1 it stops drawing, so the smoke stops.
 */
export function smoking(wounded: boolean, drawn: boolean, ended: boolean): boolean {
	return wounded && drawn && !ended;
}
