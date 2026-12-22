// Seeded noise for the flagship generator (#155). Deterministic on every
// machine: no Math.random, no platform floats beyond IEEE basics.

/** Mulberry32: a small seeded generator, 0 <= x < 1. */
export function rng(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Integer lattice hash, 0-1. */
export function hash3(x: number, y: number, z: number, seed = 0): number {
	let h =
		Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x9e3779b1);
	h = Math.imul(h ^ seed ^ (h >>> 15), 0x85ebca6b);
	h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 3D value noise, 0-1. */
export function noise3(x: number, y: number, z: number, seed = 0): number {
	const xi = Math.floor(x),
		yi = Math.floor(y),
		zi = Math.floor(z);
	const u = fade(x - xi),
		v = fade(y - yi),
		w = fade(z - zi);
	const h = (dx: number, dy: number, dz: number) => hash3(xi + dx, yi + dy, zi + dz, seed);
	return lerp(
		lerp(lerp(h(0, 0, 0), h(1, 0, 0), u), lerp(h(0, 1, 0), h(1, 1, 0), u), v),
		lerp(lerp(h(0, 0, 1), h(1, 0, 1), u), lerp(h(0, 1, 1), h(1, 1, 1), u), v),
		w
	);
}

/** Fractal sum of value noise, roughly 0-1. */
export function fbm3(x: number, y: number, z: number, octaves = 4, seed = 0): number {
	let sum = 0,
		amp = 0.5,
		norm = 0,
		f = 1;
	for (let o = 0; o < octaves; o++) {
		sum += amp * noise3(x * f, y * f, z * f, seed + o * 101);
		norm += amp;
		amp *= 0.5;
		f *= 2.03;
	}
	return sum / norm;
}

export const smoothstep = (a: number, b: number, x: number) => {
	const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
	return t * t * (3 - 2 * t);
};

export const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
