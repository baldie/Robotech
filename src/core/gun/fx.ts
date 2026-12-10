/**
 * The gun's fire drawn the Kanada way (#588): light as hand-drawn cel shapes,
 * the house style of early-80s mecha anime that Macross was animated in.
 * Every bolt is its own length and has ragged sides; the muzzle flare and the
 * impacts are lopsided starbursts with a few long spikes; and each is redrawn,
 * not scaled, from one drawing to the next. The drawings change on an
 * irregular clock of ones and twos (a 24th or a 12th of a second, no set
 * pattern), the way the UI already steps (Decisions/0011). The kill holds a
 * small strong shape a beat, then releases into a big ragged flare.
 *
 * Engine-free: this writes outlines into caller-owned arrays (no allocation per
 * shot or per frame); render/gun lays them into its two meshes. Taste call
 * (colour-lighting): a guess, not yet seen by David. `?gunfx=clean` (Options >
 * Experimental > Gun fire look) brings back #220's even tracers.
 */

export type GunFx = 'kanada' | 'clean';

/** Kanada unless the link (or the Options pick) says `gunfx=clean`. */
export function pickGunFx(search: string): GunFx {
	return new URLSearchParams(search).get('gunfx')?.trim().toLowerCase() === 'clean'
		? 'clean'
		: 'kanada';
}

/** A hash of two integers to [0, 1): the same numbers always draw the same shape. */
export function noise(a: number, b: number): number {
	let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul((b | 0) + 0x165667b1, 0x85ebca6b);
	h ^= h >>> 15;
	h = Math.imul(h, 0x2c1b3c6d);
	h ^= h >>> 12;
	h = Math.imul(h, 0x297a2d39);
	h ^= h >>> 15;
	return (h >>> 0) / 4294967296;
}

const between = (lo: number, hi: number, n: number) => lo + (hi - lo) * n;

/** The style's numbers (taste: colour-lighting, ship-and-log). Ms, and fractions of a shape. */
export const KANADA = {
	/** One drawing on ones: a 24th of a second. */
	frameMs: 1000 / 24,
	/** The share of drawings held for two; the rest change on ones. */
	twos: 0.4,
	/** A bolt's length and width, against the look's, drawn once per round: uneven. */
	boltLength: [0.5, 1.35],
	boltWidth: [0.8, 1.3],
	/** The muzzle keeps its last drawing for this share of rounds: on twos, irregularly. */
	muzzleHolds: 0.3,
	/** A burst's core: its spikes and valleys at these shares of the rim's. */
	coreSpike: 0.5,
	coreValley: 0.72,
	/** The kill: held small this long, then released. */
	killHoldMs: 110,
	/** The hold's size, the release's first drawings, its body, and its last third. */
	killSizes: [0.34, 1.15, 1, 0.82]
} as const;

export interface DrawingClock {
	/** Which drawing is up: every shape that redraws takes it into its seed. */
	drawing: number;
	/** Ms left on this drawing. */
	hold: number;
}

export function createDrawingClock(): DrawingClock {
	return { drawing: 0, hold: KANADA.frameMs };
}

/**
 * Advance by a frame. A drawing holds for one or two 24ths, picked by the
 * hash so the rhythm never repeats; under reduced motion, two or three.
 * No time (a hit-stop freeze, a pause) is a hold.
 */
export function tickDrawing(clock: DrawingClock, dtMs: number, reducedMotion: boolean): void {
	if (!(dtMs > 0)) return;
	clock.hold -= Math.min(dtMs, 1000);
	while (clock.hold <= 0) {
		clock.drawing++;
		const n = noise(clock.drawing, 0x5eed);
		const frames = reducedMotion ? (n < 0.5 ? 2 : 3) : n < KANADA.twos ? 2 : 1;
		clock.hold += frames * KANADA.frameMs;
	}
}

/** A bolt's rim: its tail point, three points up one side, its head, three down the other. */
export const BOLT_RIM = 8;
/** Its core: a narrower six-sided dash inside. */
export const BOLT_CORE = 6;

/**
 * One drawing of a bolt, as (along, across) pairs: along from -0.5 (tail) to
 * 0.5 (head), across in half-widths. The rim's 8 points, then the core's 6,
 * each a fan from its first. Sides jag in and out; the head leans off true.
 */
export function boltOutline(out: Float32Array, seed: number): void {
	const n = (i: number) => noise(seed, i);
	const head = (n(0) - 0.5) * 0.35;
	let o = 0;
	const put = (along: number, across: number) => {
		out[o++] = along;
		out[o++] = across;
	};
	// Rim: tail, up the + side, head, back down the - side.
	put(-0.5, (n(1) - 0.5) * 0.1);
	const stations = [-0.27, 0.03, 0.3];
	for (let i = 0; i < 3; i++)
		put(stations[i]! + (n(2 + i) - 0.5) * 0.12, between(0.5, 1.25, n(5 + i)));
	put(0.5, head);
	for (let i = 2; i >= 0; i--)
		put(stations[i]! + (n(8 + i) - 0.5) * 0.12, -between(0.5, 1.25, n(11 + i)));
	// Core: a pale dash, shorter, its sides uneven too.
	put(-0.42, 0);
	put(-0.18 + (n(14) - 0.5) * 0.1, between(0.22, 0.42, n(15)));
	put(0.28 + (n(16) - 0.5) * 0.1, between(0.22, 0.42, n(17)));
	put(0.46, head * 0.7);
	put(0.28 + (n(18) - 0.5) * 0.1, -between(0.22, 0.42, n(19)));
	put(-0.18 + (n(20) - 0.5) * 0.1, -between(0.22, 0.42, n(21)));
}

/** A burst's points round the turn: spikes and valleys alternating. */
export const BURST_POINTS = 12;

/** How a burst is drawn: radii as shares of its size. */
export interface BurstShape {
	/** How many of its six spikes are long, at least and at most. */
	readonly longs: readonly [number, number];
	readonly long: readonly [number, number];
	readonly short: readonly [number, number];
	readonly valley: readonly [number, number];
	/** How far a point strays from its even angle, as a share of the step. */
	readonly jitter: number;
}

export const BURSTS = {
	/** The muzzle: two long tongues, the rest stubby, lopsided. */
	muzzle: {
		longs: [1, 2],
		long: [1.2, 1.75],
		short: [0.45, 0.8],
		valley: [0.18, 0.3],
		jitter: 0.38
	},
	/** A round landing: one to three long points, small body. */
	impact: {
		longs: [1, 3],
		long: [1.1, 1.7],
		short: [0.4, 0.72],
		valley: [0.17, 0.28],
		jitter: 0.36
	},
	/** The kill's hold: a hard, compact star, three long points evenly. */
	hold: {
		longs: [3, 3],
		long: [0.95, 1.05],
		short: [0.42, 0.5],
		valley: [0.2, 0.24],
		jitter: 0.08
	},
	/** The kill released: three long ragged points, a fat body. */
	release: {
		longs: [2, 3],
		long: [0.95, 1.5],
		short: [0.45, 0.78],
		valley: [0.2, 0.34],
		jitter: 0.32
	}
} as const satisfies Record<string, BurstShape>;

/**
 * One drawing of a burst, as (angle, radius) pairs round the turn: a spike,
 * then a valley, six times; angles rising, within one turn. Radii are shares
 * of the burst's size.
 */
export function burstOutline(out: Float32Array, seed: number, shape: BurstShape): void {
	const n = (i: number) => noise(seed, 100 + i);
	const step = (Math.PI * 2) / BURST_POINTS;
	const spin = n(0) * Math.PI * 2;
	const spikes = BURST_POINTS / 2;
	const longs = shape.longs[0] + Math.floor(n(1) * (shape.longs[1] - shape.longs[0] + 1));
	const start = Math.floor(n(2) * spikes);
	// Bunched (lopsided) or spread, picked per drawing.
	const gap = longs >= 3 ? 2 : n(3) < 0.5 ? 1 : 2 + Math.floor(n(4) * 2);
	for (let i = 0; i < BURST_POINTS; i++) {
		const angle = spin + (i + (n(10 + i) - 0.5) * 2 * shape.jitter) * step;
		let radius: number;
		if (i % 2 === 1) radius = between(shape.valley[0], shape.valley[1], n(30 + i));
		else {
			const k = (i / 2 - start + spikes) % spikes;
			const isLong = k % gap === 0 && k / gap < longs;
			radius = isLong
				? between(shape.long[0], shape.long[1], n(50 + i))
				: between(shape.short[0], shape.short[1], n(50 + i));
		}
		out[i * 2] = angle;
		out[i * 2 + 1] = radius;
	}
}

/**
 * Where the kill is at `ageMs` of its `lifeMs`: the hold, small and still;
 * then the release, stepped (never tweened) through a big first drawing, its
 * body, and a thinner, smaller last third as it burns out.
 */
export function killPhase(
	ageMs: number,
	lifeMs = 600
): { phase: 'hold' | 'release'; radius: number; thin: boolean } {
	const [hold, burst, body, last] = KANADA.killSizes;
	if (ageMs < KANADA.killHoldMs) return { phase: 'hold', radius: hold, thin: false };
	const k = (ageMs - KANADA.killHoldMs) / Math.max(1, lifeMs - KANADA.killHoldMs);
	if (k < 0.16) return { phase: 'release', radius: burst, thin: false };
	if (k < 0.66) return { phase: 'release', radius: body, thin: false };
	return { phase: 'release', radius: last, thin: true };
}
