/**
 * The Earth town's light (#2890): one low sun late in the day, warm where it
 * lands and cool where it does not, and an air that thins the town out across
 * the open ground. What the town's look changes from the city's; the shaders,
 * their bands and their ink are the city's own. Kept free of Babylon so it can
 * be tested in node; render/sky/daySky.ts draws the sky over it.
 *
 * Taste call (colour-lighting): every number a guess, not yet seen by David
 * (Taste.md), in the family of his "Long and deep" for the city (#2514).
 */
import type { CityLook } from './looks';

/**
 * Degrees round from +x, the way the main street is first looked down: over
 * the left shoulder, so shadows cross the street and the walls ahead are lit.
 */
const TURN = 128;

/** Degrees over the horizon: a shadow is about 3.3 times as long as its house is tall. */
const HEIGHT = 17;

const h = (HEIGHT * Math.PI) / 180;
const a = (TURN * Math.PI) / 180;

/** Unit vector toward the sun. It never moves: there is no day and night. */
export const TOWN_SUN = [
	Math.cos(h) * Math.cos(a),
	Math.sin(h),
	Math.cos(h) * Math.sin(a)
] as const satisfies readonly [number, number, number];

/** What the town's look has in place of the city's (looks.ts CITY_LOOK). */
export const TOWN_LIGHT = {
	key: TOWN_SUN,
	// The sky at the horizon, all the way round: the far ground runs into it with no line.
	haze: [0.95, 0.84, 0.72],
	// Clear down the length of the expanded main street so downtown draws the eye, and the town barely there from the far desert edge (#3815).
	hazeRange: [130, 920, 0.92],
	edge: true,
	inkFade: 720,
	sun: {
		lit: [1.09, 1, 0.88],
		shade: [0.8, 0.87, 1.1],
		keep: 0.6
	}
} as const satisfies Partial<CityLook>;
