/**
 * Building shadows (#2442, Options > Experimental): where the hold's daylight
 * comes from, and how dark the shade under it is. With either option the
 * buildings also cast over the whole hold (shadowRig.ts `far`): today's shadows
 * stop about 500 m ahead of the player, so from the air most of the city had
 * none. Kept free of Babylon so it can be tested in node.
 *
 * Today's light is 31 degrees off vertical, ahead and to the left of the way
 * the player flies in: the walls they see first are all in shade, and the
 * shadows fall toward them, hidden behind their own buildings' roofs. These come
 * from behind and across the avenues (which run along x), so a tower
 * shows a lit face and a dark one, and lays its shadow over the street.
 *
 * Taste call (colour-lighting): every number is a guess, not yet seen by David
 * (Taste.md).
 */
export interface CitySun {
	/** Unit vector toward the light; null keeps the look's own (looks.ts), and its shadows' reach. */
	readonly key: readonly [number, number, number] | null;
	/** Of the light a shadowed face keeps today, how much it keeps: 1 is today's tone. */
	readonly keep: number;
}

export const TODAYS_SUN: CitySun = { key: null, keep: 1 };

/**
 * Degrees round from +x, the way the player flies in, that the light comes
 * from: behind, and as much across the avenues as down them. Turned further to
 * either side it grazes one set of walls more than today's light does any, and
 * a ledge's shadow on them breaks into a sawtooth.
 */
const TURN = 135;

/** A light `off` degrees from straight overhead: a ceiling's lamps slant, they never rake like a low sun. */
function overhead(off: number): readonly [number, number, number] {
	const t = (off * Math.PI) / 180;
	const a = (TURN * Math.PI) / 180;
	return [Math.sin(t) * Math.cos(a), Math.cos(t), Math.sin(t) * Math.sin(a)];
}

export const CITY_SUNS = {
	/** Under 25.8 degrees, streets and roofs take the brightest cel band, so the shade on them reads hard. */
	angled: { key: overhead(25), keep: 1 },
	/** The most slant asked for, a shadow 0.58 of its tower's height, and a deeper shade. */
	long: { key: overhead(30), keep: 0.8 }
} as const satisfies Record<string, CitySun>;

/** `?citysun=angled|long`: `view`. Anything else is today's. */
export function pickCitySun(search: string): CitySun {
	const raw = new URLSearchParams(search).get('citysun')?.trim().toLowerCase();
	return raw === 'angled' || raw === 'long' ? CITY_SUNS[raw] : TODAYS_SUN;
}
