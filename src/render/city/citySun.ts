/**
 * Building shadows (#2442, standard since #2625): where the hold's daylight
 * comes from. The buildings also cast over the whole hold (shadowRig.ts, the
 * far map), in a deeper shade (shadowLook.ts). Kept free of Babylon so it can
 * be tested in node.
 *
 * The light comes from behind the way the player flies in and across the
 * avenues (which run along x), so a tower shows a lit face and a dark one, and
 * lays its shadow over the street. From ahead, as it was before, every wall
 * they saw first was in shade and hid its own shadow.
 *
 * David's verdict (colour-lighting, #2514): "B, Long and deep" (Taste.md).
 */

/**
 * Degrees round from +x, the way the player flies in, that the light comes
 * from: behind, and as much across the avenues as down them. Turned further to
 * either side it grazes one set of walls more, and a ledge's shadow on them
 * breaks into a sawtooth.
 */
const TURN = 135;

/** Degrees from straight overhead: a ceiling's lamps slant, they never rake like a low sun. A shadow is 0.58 of its tower's height. */
const SLANT = 30;

const t = (SLANT * Math.PI) / 180;
const a = (TURN * Math.PI) / 180;

/** Unit vector toward the light. */
export const CITY_SUN = [
	Math.sin(t) * Math.cos(a),
	Math.cos(t),
	Math.sin(t) * Math.sin(a)
] as const satisfies readonly [number, number, number];
