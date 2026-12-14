/**
 * Speed motes (#154): a light field of dust around the camera that streams
 * past, so speed reads at a glance in empty space.
 *
 * The field is a lattice: each mote is a seed in the unit cube, repeated every
 * `box` metres in every direction, and the copy drawn is the one inside the
 * box centred on the eye (`wrapAround`). So a mote holds still in the world
 * while the camera flies through it, and one the camera leaves behind comes
 * back on the far side; the field never runs out at any speed or heading.
 * The render module repeats `wrapAround` and `moteFade` in its vertex shader:
 * one draw call, nothing allocated per frame. This module is the engine-free
 * half, tested in node.
 */
import { smoothstep, type Vec3 } from '../math';

export interface MoteSpec {
	/** Motes in the box. */
	readonly count: number;
	/** Side of the camera-centred box, metres. */
	readonly box: number;
	/** Fade in from the camera over [start, end] metres: none closer than `start`. */
	readonly near: readonly [number, number];
	/** Fade out over [start, end] metres; `end` sits inside the box, so the wrap never shows. */
	readonly far: readonly [number, number];
	/** A mote's real radius, metres. */
	readonly size: number;
	/** Smallest on-screen radius, pixels at 800 px of render height. */
	readonly minPixels: number;
	/** Peak brightness, 0-1, before the fades. */
	readonly intensity: number;
	/** Linear RGB, 0-1. */
	readonly color: readonly [number, number, number];
	/**
	 * Exposure for the streak, seconds: a mote stretches over the path it made
	 * relative to the camera in this long. 0 draws plain specks.
	 */
	readonly streakSeconds: number;
}

/**
 * A: fine dust. Many faint specks, cool white, short streaks.
 * B: sparse debris. Fewer, bigger, warmer grit with longer streaks.
 * Both invented: nothing in canon puts dust here, and none says there is none.
 */
export const MOTES = {
	a: {
		count: 1400,
		box: 160,
		near: [3, 10],
		far: [55, 80],
		size: 0.06,
		minPixels: 1,
		intensity: 0.9,
		color: [0.78, 0.86, 1],
		streakSeconds: 0.035
	},
	b: {
		count: 500,
		box: 200,
		near: [4, 14],
		far: [70, 100],
		size: 0.25,
		minPixels: 1.3,
		intensity: 1,
		color: [1, 0.88, 0.72],
		streakSeconds: 0.06
	}
} as const satisfies Record<string, MoteSpec>;

export type MotesId = keyof typeof MOTES;
export const DEFAULT_MOTES: MotesId = 'a';

/** Four vertices a mote, addressed by 16-bit indices, as the stars are. */
export const MAX_MOTES = Math.floor(65535 / 4);

/** `?motes=a|b|off`; anything else is the default. Null for off. */
export function pickMotes(search: string): MoteSpec | null {
	const value = new URLSearchParams(search).get('motes')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	if (value === 'off') return null;
	return value && Object.hasOwn(MOTES, value) ? MOTES[value as MotesId] : MOTES[DEFAULT_MOTES];
}

/** Half the motes on a low-power device, and half again for `prefers-reduced-motion`. */
export function moteCount(
	spec: MoteSpec,
	{ lowPower, reducedMotion }: { lowPower: boolean; reducedMotion: boolean }
): number {
	let count = spec.count;
	if (lowPower) count /= 2;
	if (reducedMotion) count /= 2;
	return Math.min(MAX_MOTES, Math.round(count));
}

/** GLSL's mod: the result takes the sign of `b`. */
const mod = (a: number, b: number) => a - b * Math.floor(a / b);

/**
 * The world position of the copy of `seed` (unit cube) inside the box centred
 * on `eye`: each axis lands in [eye - box/2, eye + box/2). The vertex shader
 * does the same.
 */
export function wrapAround(seed: Vec3, eye: Vec3, box: number): Vec3 {
	const axis = (s: number, e: number) => e + mod(s * box - e + box / 2, box) - box / 2;
	return { x: axis(seed.x, eye.x), y: axis(seed.y, eye.y), z: axis(seed.z, eye.z) };
}

/** Brightness by distance from the eye: none at the lens, none by the edge of the box. */
export function moteFade(distance: number, spec: MoteSpec): number {
	return (
		smoothstep(spec.near[0], spec.near[1], distance) *
		(1 - smoothstep(spec.far[0], spec.far[1], distance))
	);
}

/**
 * The field fades in with the camera's speed: absent while it stands still (the
 * title, the deck before launch, the frozen ending), full by idle throttle.
 */
export const SPEED_FADE: readonly [number, number] = [2, 30];

export function speedFade(speed: number): number {
	return smoothstep(SPEED_FADE[0], SPEED_FADE[1], speed);
}

/** Time constant of the velocity filter, seconds: hides frame-time jitter. */
export const VELOCITY_SMOOTHING = 0.08;

export interface MoteMotion {
	/** The eye last frame. */
	readonly eye: Vec3;
	/** False until the first frame has been seen. */
	started: boolean;
	/** The eye's world velocity, metres/second, smoothed. */
	readonly velocity: Vec3;
}

export function createMoteMotion(): MoteMotion {
	return { eye: { x: 0, y: 0, z: 0 }, started: false, velocity: { x: 0, y: 0, z: 0 } };
}

function setVec(to: Vec3, x: number, y: number, z: number) {
	to.x = x;
	to.y = y;
	to.z = z;
}

/**
 * Follows the eye's real motion, frame to frame, in place (nothing allocated a
 * frame). Measured from the camera rather than read from the flight model, so
 * the streaks match what the screen does: the on-rails launch streaks and the
 * frozen ending does not.
 *
 * `dtMs` is the game's frame time (core/loop frameDelta), which is 0 while the
 * game is paused or a frame is discarded. Such a frame moves the eye along but
 * keeps the velocity: the field holds still behind the menu rather than fading.
 */
export function stepMoteMotion(motion: MoteMotion, eye: Vec3, dtMs: number): MoteMotion {
	const last = motion.eye,
		v = motion.velocity;
	if (!motion.started || dtMs <= 0) {
		motion.started = true;
		setVec(last, eye.x, eye.y, eye.z);
		return motion;
	}
	const dt = dtMs / 1000;
	const rx = (eye.x - last.x) / dt,
		ry = (eye.y - last.y) / dt,
		rz = (eye.z - last.z) / dt;
	setVec(last, eye.x, eye.y, eye.z);
	const k = -Math.expm1(-dt / VELOCITY_SMOOTHING);
	setVec(v, v.x + (rx - v.x) * k, v.y + (ry - v.y) * k, v.z + (rz - v.z) * k);
	return motion;
}

/**
 * A camera cut (a reset): the eye is somewhere new and nothing moved to get
 * there. Explicit rather than guessed from the jump's speed, which would
 * depend on the frame rate.
 */
export function cutMoteMotion(motion: MoteMotion, eye: Vec3): MoteMotion {
	motion.started = true;
	setVec(motion.eye, eye.x, eye.y, eye.z);
	setVec(motion.velocity, 0, 0, 0);
	return motion;
}

export interface MoteField {
	/** Unit-cube seeds, xyz per mote. */
	readonly seeds: Float32Array;
	/** Per-mote brightness, (0, 1]: most faint, a few bright. */
	readonly brightness: Float32Array;
}

/** The sky's LCG (render/sky/starfield), restated: core does not import render. */
function lcg(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
		return s / 4294967296;
	};
}

export function generateMotes(count: number, seed = 1540): MoteField {
	const random = lcg(seed);
	const seeds = new Float32Array(count * 3);
	const brightness = new Float32Array(count);
	for (let i = 0; i < count; i++) {
		// Math.fround can round 0.99999999 up to 1; keep the seeds inside [0, 1).
		for (let k = 0; k < 3; k++) seeds[i * 3 + k] = Math.min(random(), 0.9999);
		brightness[i] = 0.45 + 0.55 * Math.pow(random(), 2);
	}
	return { seeds, brightness };
}
