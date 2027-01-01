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
import type { SkyPaint } from '../sky/daySky';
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

/** Unit vector toward the sun in wave 1's afternoon; the sun goes down across waves (#4264, standard since #4344, `TOWN_LIGHTS`). */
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

type V3 = [number, number, number];
type Fixed = readonly [number, number, number];

/** One light the town is fought in (#4264). */
export interface TownLook {
	/** Degrees the sun is over the horizon. */
	readonly height: number;
	readonly haze: Fixed;
	readonly lit: Fixed;
	readonly shade: Fixed;
	readonly keep: number;
	readonly sky: SkyPaint;
}

/**
 * The sun goes down (#4264): the afternoon as it is, gold, and sunset (core/earth/sunDown
 * says which wave gets which). Two things hold them all: the sun stays over 9 degrees,
 * under which the shaders call flat ground shade (shadowShader cityShadow) and the whole
 * town would go dark; and the shade stays near as light as the afternoon's, so an Invid
 * in it still shows on a phone outdoors. The colours do the rest.
 *
 * Taste call (colour-lighting): guesses, not yet seen by David (Taste.md).
 */
export const TOWN_LIGHTS: readonly [TownLook, TownLook, TownLook] = [
	{
		height: HEIGHT,
		haze: TOWN_LIGHT.haze,
		...TOWN_LIGHT.sun,
		sky: {
			pale: [0.8, 0.87, 0.86],
			high: [0.36, 0.6, 0.82],
			glow: [1, 0.8, 0.5],
			cloudLit: [0.95, 0.89, 0.8],
			cloudShade: [0.78, 0.76, 0.82]
		}
	},
	{
		height: 13.5,
		haze: [0.98, 0.79, 0.55],
		lit: [1.17, 0.98, 0.72],
		shade: [0.85, 0.83, 1.03],
		keep: 0.6,
		sky: {
			pale: [0.94, 0.8, 0.67],
			high: [0.5, 0.57, 0.78],
			glow: [1, 0.78, 0.42],
			cloudLit: [0.99, 0.85, 0.64],
			cloudShade: [0.76, 0.66, 0.8]
		}
	},
	{
		height: 10,
		haze: [0.95, 0.56, 0.47],
		lit: [1.24, 0.89, 0.64],
		shade: [0.86, 0.76, 1.1],
		keep: 0.6,
		sky: {
			pale: [0.84, 0.47, 0.56],
			high: [0.31, 0.26, 0.56],
			glow: [1, 0.72, 0.42],
			cloudLit: [0.98, 0.61, 0.47],
			cloudShade: [0.5, 0.34, 0.62]
		}
	}
];

const mix = (x: number, y: number, k: number) => (k <= 0 ? x : k >= 1 ? y : x + (y - x) * k);
const mix3 = (x: Fixed, y: Fixed, k: number): V3 => [
	mix(x[0], y[0], k),
	mix(x[1], y[1], k),
	mix(x[2], y[2], k)
];

/** The look at `light`: 0, 1 and 2 are `TOWN_LIGHTS`, and what lies between is on its way from one to the next. */
export function townLookAt(light: number): TownLook {
	const from = light < 1 ? 0 : 1;
	const k = light - from;
	const [x, y] = [TOWN_LIGHTS[from], TOWN_LIGHTS[from === 0 ? 1 : 2]];
	const [p, q] = [x.sky, y.sky];
	return {
		height: mix(x.height, y.height, k),
		haze: mix3(x.haze, y.haze, k),
		lit: mix3(x.lit, y.lit, k),
		shade: mix3(x.shade, y.shade, k),
		keep: mix(x.keep, y.keep, k),
		sky: {
			pale: mix3(p.pale, q.pale, k),
			high: mix3(p.high, q.high, k),
			glow: mix3(p.glow, q.glow, k),
			cloudLit: mix3(p.cloudLit, q.cloudLit, k),
			cloudShade: mix3(p.cloudShade, q.cloudShade, k)
		}
	};
}

/** Toward a sun `height` degrees up, over the same point of the horizon as `TOWN_SUN`. */
export function sunAt(height: number): V3 {
	const up = (height * Math.PI) / 180;
	return [Math.cos(up) * Math.cos(a), Math.sin(up), Math.cos(up) * Math.sin(a)];
}

/** `TOWN_LIGHT` with numbers of its own that a run can change (render/sky/sunDownView). */
export interface MovingLight extends Partial<CityLook> {
	readonly key: V3;
	readonly haze: V3;
	readonly sun: { readonly lit: V3; readonly shade: V3; keep: number };
}

/**
 * One to a scene. What the town's views hand on (`cityLookOf`, and copies of it) shares
 * these very arrays, so whatever is made later is made in the light there is by then.
 */
export const movingLight = (): MovingLight => ({
	...TOWN_LIGHT,
	key: [...TOWN_LIGHT.key],
	haze: [...TOWN_LIGHT.haze],
	sun: { lit: [...TOWN_LIGHT.sun.lit], shade: [...TOWN_LIGHT.sun.shade], keep: TOWN_LIGHT.sun.keep }
});
