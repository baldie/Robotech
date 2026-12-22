// Seeded star generation, kept free of Babylon so it can be tested in node.
import { normalize, type Vec3 } from '../vec3';

export interface StarSpec {
	/** Stars on the celestial sphere. */
	readonly count: number;
	/** Share of stars pulled into the galactic band, 0 for none. */
	readonly bandShare: number;
	/** How far star colours lean from white toward their temperature tint, 0-1. */
	readonly tint: number;
}

/** The sky David chose on #58: B, stars with a nebula band. */
export const SKY: StarSpec = { count: 14000, bandShare: 0.45, tint: 0.55 };

export interface Starfield {
	/** Unit directions, xyz per star. */
	readonly directions: Float32Array;
	/** Display colour, rgb per star (0-1). */
	readonly colors: Float32Array;
	/** Brightness per star, 0 (faintest) to 1 (brightest). */
	readonly brightness: Float32Array;
}

/**
 * The galactic band's plane normal. The band passes straight through +Z, the
 * direction the player faces at spawn, tilted so it crosses the view on a
 * diagonal behind the SDF-1.
 */
export const BAND_NORMAL: Vec3 = normalize([0.62, 0.78, 0.08]);
/** Angular half-width (radians, one sigma) of the band's star concentration. */
export const BAND_SIGMA = 0.16;

// Approximate sRGB tints of stellar classes O/B through M, weighted roughly by
// how often they appear among naked-eye stars.
const TEMPERATURES: readonly (readonly [weight: number, r: number, g: number, b: number])[] = [
	[0.1, 0.62, 0.72, 1.0],
	[0.25, 0.8, 0.86, 1.0],
	[0.3, 1.0, 0.98, 0.95],
	[0.2, 1.0, 0.92, 0.78],
	[0.11, 1.0, 0.79, 0.58],
	[0.04, 1.0, 0.64, 0.46]
];

export function seededRandom(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
		return s / 4294967296;
	};
}

/** Standard normal sample (Box-Muller). */
function gaussian(random: () => number): number {
	return Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
}

/** Two unit vectors spanning the band plane. */
function bandBasis(): [[number, number, number], [number, number, number]] {
	const [nx, ny, nz] = BAND_NORMAL;
	// +Z projected into the plane, so the band runs through the spawn view.
	const along = normalize([-nz * nx, -nz * ny, 1 - nz * nz]);
	const across: [number, number, number] = [
		ny * along[2] - nz * along[1],
		nz * along[0] - nx * along[2],
		nx * along[1] - ny * along[0]
	];
	return [along, across];
}

/**
 * Brightness follows a power law, as the real sky does: each step brighter has
 * fewer stars (N(>L) ~ L^-1.5, the uniform-density count). Mapped onto 0-1 on
 * a log scale so most stars sit faint and a few dozen stand out.
 */
function sampleBrightness(random: () => number): number {
	const ratio = Math.min(Math.pow(1 - random(), -1 / 1.5), 400);
	return Math.log(ratio) / Math.log(400);
}

export function generateStars(spec: StarSpec = SKY, seed = 7301): Starfield {
	const random = seededRandom(seed);
	const { count } = spec;
	const directions = new Float32Array(count * 3);
	const colors = new Float32Array(count * 3);
	const brightness = new Float32Array(count);
	const [along, across] = bandBasis();
	const totalWeight = TEMPERATURES.reduce((sum, t) => sum + t[0], 0);
	for (let i = 0; i < count; i++) {
		let dir: [number, number, number];
		if (random() < spec.bandShare) {
			const longitude = random() * Math.PI * 2;
			const latitude = gaussian(random) * BAND_SIGMA;
			const c = Math.cos(latitude),
				s = Math.sin(latitude);
			const [cl, sl] = [Math.cos(longitude), Math.sin(longitude)];
			dir = normalize([
				(along[0] * cl + across[0] * sl) * c + BAND_NORMAL[0] * s,
				(along[1] * cl + across[1] * sl) * c + BAND_NORMAL[1] * s,
				(along[2] * cl + across[2] * sl) * c + BAND_NORMAL[2] * s
			]);
		} else {
			// Uniform on the sphere.
			const y = random() * 2 - 1,
				angle = random() * Math.PI * 2,
				radial = Math.sqrt(1 - y * y);
			dir = [Math.cos(angle) * radial, y, Math.sin(angle) * radial];
		}
		directions.set(dir, i * 3);
		let pick = random() * totalWeight;
		let tone = TEMPERATURES[0]!;
		for (const t of TEMPERATURES) {
			tone = t;
			pick -= t[0];
			if (pick <= 0) break;
		}
		for (let k = 0; k < 3; k++) colors[i * 3 + k] = 1 + (tone[k + 1]! - 1) * spec.tint;
		brightness[i] = sampleBrightness(random);
	}
	return { directions, colors, brightness };
}
