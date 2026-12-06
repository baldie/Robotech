// The painted backdrop behind the stars, baked once at load into a small cube
// map: zero downloaded bytes and one texture sample per pixel at run time.
// Kept free of Babylon so it can be tested in node.
import { BAND_NORMAL, seededRandom } from './starfield';

export type Backdrop = 'nebula' | 'navy';
type Rgb = [number, number, number];

/** The scene's clear colour; the nebula's empty sky matches look A exactly. */
export const SPACE: Readonly<Rgb> = [0.022, 0.041, 0.073];
/** Where the key light comes from in scene.ts; the navy look brightens toward it. */
const KEY_LIGHT = normalize([0.7, 1, -0.45]);

function normalize(v: Rgb): Rgb {
	const l = Math.hypot(v[0], v[1], v[2]);
	return [v[0] / l, v[1] / l, v[2] / l];
}

const smoothstep = (a: number, b: number, x: number) => {
	const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
	return t * t * (3 - 2 * t);
};

/** Seeded 3D value noise on a 256-entry lattice, roughly 0-1. */
function valueNoise(seed: number): (x: number, y: number, z: number) => number {
	const random = seededRandom(seed);
	const values = Float32Array.from({ length: 256 }, () => random());
	const perm = Uint8Array.from({ length: 256 }, (_, i) => i);
	for (let i = 255; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[perm[i], perm[j]] = [perm[j]!, perm[i]!];
	}
	const at = (x: number, y: number, z: number) =>
		values[perm[(perm[(perm[x & 255]! + y) & 255]! + z) & 255]!]!;
	const fade = (t: number) => t * t * (3 - 2 * t);
	return (x, y, z) => {
		const xi = Math.floor(x),
			yi = Math.floor(y),
			zi = Math.floor(z);
		const u = fade(x - xi),
			v = fade(y - yi),
			w = fade(z - zi);
		const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
		return lerp(
			lerp(
				lerp(at(xi, yi, zi), at(xi + 1, yi, zi), u),
				lerp(at(xi, yi + 1, zi), at(xi + 1, yi + 1, zi), u),
				v
			),
			lerp(
				lerp(at(xi, yi, zi + 1), at(xi + 1, yi, zi + 1), u),
				lerp(at(xi, yi + 1, zi + 1), at(xi + 1, yi + 1, zi + 1), u),
				v
			),
			w
		);
	};
}

function fbm(noise: (x: number, y: number, z: number) => number, d: Rgb, scale: number) {
	let sum = 0,
		amp = 0.5,
		f = scale;
	for (let o = 0; o < 5; o++) {
		sum += amp * noise(d[0] * f + o * 17.1, d[1] * f, d[2] * f);
		f *= 2.03;
		amp *= 0.5;
	}
	return sum / 0.97;
}

/**
 * Direction through texel (x, y) of cube face `face`, in WebGL's face order
 * (+X, -X, +Y, -Y, +Z, -Z) and orientation, row 0 first.
 */
export function faceDirection(face: number, x: number, y: number, size: number): Rgb {
	const u = (2 * (x + 0.5)) / size - 1,
		v = (2 * (y + 0.5)) / size - 1;
	const raw: Rgb[] = [
		[1, -v, -u],
		[-1, -v, u],
		[u, 1, v],
		[u, -1, -v],
		[u, -v, 1],
		[-u, -v, -1]
	];
	return normalize(raw[face]!);
}

/** Colour of the backdrop in direction `d` (unit vector), sRGB 0-1. */
export function backdropShader(kind: Backdrop, seed = 4410): (d: Rgb) => Rgb {
	if (kind === 'navy') {
		// A clean cel-style gradient: deep navy away from the sun, a brighter
		// cobalt toward it.
		const dark: Rgb = [0.008, 0.018, 0.07],
			light: Rgb = [0.07, 0.15, 0.36];
		return (d) => {
			const t = Math.pow(
				(d[0] * KEY_LIGHT[0] + d[1] * KEY_LIGHT[1] + d[2] * KEY_LIGHT[2] + 1) / 2,
				2
			);
			return [0, 1, 2].map((k) => dark[k]! + (light[k]! - dark[k]!) * t) as Rgb;
		};
	}
	const clouds = valueNoise(seed),
		lanes = valueNoise(seed + 1),
		hue = valueNoise(seed + 2);
	const blue: Rgb = [0.1, 0.17, 0.4],
		violet: Rgb = [0.24, 0.12, 0.36],
		warm: Rgb = [0.34, 0.24, 0.3];
	return (d) => {
		const latitude = Math.asin(
			Math.max(
				-1,
				Math.min(1, d[0] * BAND_NORMAL[0] + d[1] * BAND_NORMAL[1] + d[2] * BAND_NORMAL[2])
			)
		);
		const band = Math.exp(-((latitude / 0.3) ** 2));
		const core = Math.exp(-((latitude / 0.09) ** 2));
		const f = fbm(clouds, d, 2.2);
		const glow = band * smoothstep(0.25, 0.75, f * 0.8 + band * 0.25);
		const dust = core * smoothstep(0.48, 0.66, fbm(lanes, d, 4.5)) * 0.75;
		const h = smoothstep(0.35, 0.65, fbm(hue, d, 1.4));
		const out: Rgb = [0, 0, 0];
		for (let k = 0; k < 3; k++) {
			const tint = blue[k]! + (violet[k]! - blue[k]!) * h;
			out[k] = (SPACE[k]! + glow * tint * 0.5 + core * f * warm[k]! * 0.35) * (1 - dust);
		}
		return out;
	};
}

/** Six RGBA faces, `size` texels square, ready for a RawCubeTexture. */
export function paintBackdrop(kind: Backdrop, size: number, seed?: number): Uint8Array[] {
	const shade = backdropShader(kind, seed);
	return [0, 1, 2, 3, 4, 5].map((face) => {
		const pixels = new Uint8Array(size * size * 4);
		for (let y = 0; y < size; y++) {
			for (let x = 0; x < size; x++) {
				const c = shade(faceDirection(face, x, y, size));
				const i = (y * size + x) * 4;
				pixels[i] = Math.round(Math.min(1, Math.max(0, c[0])) * 255);
				pixels[i + 1] = Math.round(Math.min(1, Math.max(0, c[1])) * 255);
				pixels[i + 2] = Math.round(Math.min(1, Math.max(0, c[2])) * 255);
				pixels[i + 3] = 255;
			}
		}
		return pixels;
	});
}
