// The backdrop battle's explosions after the flash (#197): sparks flung out,
// an ember ring that lingers, and a brief wash of light over the hulls near
// it. Engine-free so the stages are tested in node; the debris shader in
// effects.ts reads these numbers and mirrors these curves.
//
// Ages are in units of the core flash's life: 0 is the pop, 1 is when the
// cel flash (index.ts flashFragment) has dissolved. Distances are in units
// of the flash's radius.

/** The cel flash lives this share of its slot's cycle; the rest is quiet. */
export const FLASH_LIFE = 0.32;

/** `?explosions=off` keeps the plain cel flash of before #197; anything else gets the stages. */
export function pickExplosions(search: string): boolean {
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return new URLSearchParams(search).get('explosions')?.trim().toLowerCase() !== 'off';
}

/** Sparks per explosion: streaks flung out at hashed angles. */
export const SPARKS = 6;
export const SPARK_LIFE = 1.4;
/** How far the sparks get, in flash radii. */
export const SPARK_REACH = 2.4;
/** A spark's streak length when it leaves the core, in flash radii. */
export const SPARK_LENGTH = 0.55;

export const RING_START = 0.3;
export const RING_END = 2.1;
/** How far the ring widens past the core's rim, and how bright it starts: an afterglow, not a shockwave. */
export const RING_GROWTH = 0.7;
export const RING_PEAK = 0.42;
export const HALO_LIFE = 0.16;
/** The halo's radius in flash radii: wide enough to catch the hulls around it. */
export const HALO_RADIUS = 3.4;
/** The halo's strength at the pop: a wash, never a second flash. */
export const HALO_PEAK = 0.28;

/** When the last stage is over. */
export const EXPLOSION_END = Math.max(SPARK_LIFE, RING_END, HALO_LIFE);

export interface SparkStage {
	/** Distance of the streak's head from the centre. */
	readonly reach: number;
	readonly length: number;
	/** 0 hidden to 1 full. */
	readonly fade: number;
}

/** Ease-out: fast off the blast, slowing as it goes. */
export function sparkAt(age: number): SparkStage {
	const a = age / SPARK_LIFE;
	if (a < 0 || a >= 1) return { reach: 0, length: 0, fade: 0 };
	const out = 1 - (1 - a) * (1 - a);
	return {
		reach: 0.35 + (SPARK_REACH - 0.35) * out,
		length: SPARK_LENGTH * (1 - a),
		fade: 1 - a
	};
}

export interface RingStage {
	readonly radius: number;
	/** Band width, in flash radii. */
	readonly width: number;
	readonly fade: number;
}

/** A thin band that widens out of the dying core and cools away. */
export function ringAt(age: number): RingStage {
	const a = (age - RING_START) / (RING_END - RING_START);
	if (a < 0 || a >= 1) return { radius: 0, width: 0, fade: 0 };
	return {
		radius: 0.85 + RING_GROWTH * Math.sqrt(a),
		width: 0.06 + 0.16 * (1 - a),
		fade: RING_PEAK * (1 - a) ** 1.5
	};
}

export interface HaloStage {
	readonly radius: number;
	readonly fade: number;
}

export function haloAt(age: number): HaloStage {
	const a = age / HALO_LIFE;
	if (a < 0 || a >= 1) return { radius: HALO_RADIUS, fade: 0 };
	return { radius: HALO_RADIUS, fade: HALO_PEAK * (1 - a) };
}
