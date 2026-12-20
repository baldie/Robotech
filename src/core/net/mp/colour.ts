/**
 * Seat colours (#1556, #2217, spec section 7.1): the first five in join order
 * are red, blue, green, yellow and purple. A seat takes its pick if free, else
 * the lowest one free, and frees it when it goes. Past five (seats 6 to 8),
 * the server draws 24 candidate hues in OKLCH from the world's seed and join
 * count, rejects any within ΔE 20 of the foe red-pink (#ff5a6e), and picks the
 * one farthest (in OKLab ΔE) from every colour currently in play.
 */
import { SEAT_COLOURS } from '../../livery/colours';

export { SEAT_COLOURS };

/** Enemy radar/HUD red-pink; generated seat colours stay at least FOE_MIN_DELTA_E away. */
export const FOE_COLOUR = '#ff5a6e';
export const FOE_MIN_DELTA_E = 20;

const CANDIDATE_COUNT = 24;
const GEN_LIGHTNESS = 0.68;
const GEN_CHROMA = 0.15;

export interface ColourGen {
	readonly seed?: number | null;
	readonly joinCount?: number;
}

type Vec3 = readonly [number, number, number];

function clamp01(x: number): number {
	return x < 0 ? 0 : x > 1 ? 1 : x;
}

function srgbToLinear(c: number): number {
	return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(c: number): number {
	const v = clamp01(c);
	return v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
}

function hexToRgb(hex: string): Vec3 {
	const h = hex.startsWith('#') ? hex.slice(1) : hex;
	return [
		parseInt(h.slice(0, 2), 16) / 255,
		parseInt(h.slice(2, 4), 16) / 255,
		parseInt(h.slice(4, 6), 16) / 255
	];
}

function rgbToHex([r, g, b]: Vec3): string {
	const byte = (v: number) =>
		Math.round(clamp01(v) * 255)
			.toString(16)
			.padStart(2, '0');
	return `#${byte(r)}${byte(g)}${byte(b)}`;
}

/** Björn Ottosson's sRGB -> OKLab conversion. */
function rgbToOklab([sr, sg, sb]: Vec3): Vec3 {
	const r = srgbToLinear(sr);
	const g = srgbToLinear(sg);
	const b = srgbToLinear(sb);

	const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

	return [
		0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
		1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
		0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
	];
}

function oklchToHex(L: number, C: number, hDeg: number): string {
	const rad = (hDeg * Math.PI) / 180;
	const a = C * Math.cos(rad);
	const b = C * Math.sin(rad);

	const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
	const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
	const s_ = L - 0.0894841775 * a - 1.291485548 * b;

	const l = l_ * l_ * l_;
	const m = m_ * m_ * m_;
	const s = s_ * s_ * s_;

	const r = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
	const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
	const bl = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

	return rgbToHex([linearToSrgb(r), linearToSrgb(g), linearToSrgb(bl)]);
}

/** Perceptual distance between two `#rrggbb` colours in OKLab, scaled 0..100. */
export function oklabDeltaE(hexA: string, hexB: string): number {
	const [L1, a1, b1] = rgbToOklab(hexToRgb(hexA));
	const [L2, a2, b2] = rgbToOklab(hexToRgb(hexB));
	return 100 * Math.hypot(L1 - L2, a1 - a2, b1 - b2);
}

/** Deterministic PRNG (mulberry32) seeded from world seed and join count. */
function makeRng(seed: number, joinCount: number): () => number {
	let state = ((seed | 0) ^ Math.imul((joinCount | 0) + 1, 0x9e3779b1)) >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function generateColour(taken: readonly string[], gen?: ColourGen): string {
	const rng = makeRng(gen?.seed ?? 0, gen?.joinCount ?? taken.length);
	let bestHex: string | null = null;
	let bestMinDist = -1;
	let fallbackHex = '#00a8c6';
	let fallbackDist = -1;

	for (let i = 0; i < CANDIDATE_COUNT; i++) {
		const hue = rng() * 360;
		const hex = oklchToHex(GEN_LIGHTNESS, GEN_CHROMA, hue);
		const foeDist = oklabDeltaE(hex, FOE_COLOUR);
		let minDist = Infinity;
		for (const t of taken) {
			const d = oklabDeltaE(hex, t);
			if (d < minDist) minDist = d;
		}
		if (minDist > fallbackDist) {
			fallbackDist = minDist;
			fallbackHex = hex;
		}
		if (foeDist < FOE_MIN_DELTA_E) continue;
		if (minDist > bestMinDist) {
			bestMinDist = minDist;
			bestHex = hex;
		}
	}
	return bestHex ?? fallbackHex;
}

/**
 * The colour for a new seat: honours `wanted` if it is one of the five and free;
 * else the lowest of the five not in `taken`; past five, draws 24 OKLCH
 * candidates from `(seed, joinCount)` away from the foe red-pink and takes the
 * one farthest from every colour in play.
 */
export function pickColour(taken: readonly string[], wanted?: string, gen?: ColourGen): string {
	if (wanted && SEAT_COLOURS.some((c) => c.hex === wanted) && !taken.includes(wanted)) {
		return wanted;
	}
	const free = SEAT_COLOURS.find((c) => !taken.includes(c.hex));
	if (free) return free.hex;
	return generateColour(taken, gen);
}
