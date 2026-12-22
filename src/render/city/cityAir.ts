/**
 * The city's air (#2441, standard since #2497): the distance haze pushed past
 * the near blocks, and a filmic curve over the city's frame. Kept free of
 * Babylon so it can be tested in node; haze.ts and filmPass.ts draw it.
 *
 * The city's own shaders write displayed colours, never tone mapped (the ACES
 * in lighting/index.ts reaches Babylon's materials only), so the curve goes
 * over the finished frame instead.
 *
 * Seen and picked by David: B, far haze with film contrast (#2494, Taste.md).
 */

/** Haze near (m): the look's own is 90 (looks.ts). The street's height fog scales with it (shader.ts atmosHaze). */
export const FAR_HAZE_NEAR = 300;

/**
 * Exposure into the ACES curve, before it is scaled to keep white white.
 * Lower keeps more of the curve's toe: at 0.5 a mid grey stays put, what is
 * under it darkens and what is over it lifts.
 */
export const FILM_EXPOSURE = 0.5;

export interface CityAir {
	/** Metres from the eye the haze starts; null keeps the look's own. */
	readonly hazeNear: number | null;
	/** Whether the film curve is drawn over the city's frame. */
	readonly film: boolean;
}

/** The look's own haze and no film: `?cityair=off`. */
export const PLAIN_AIR: CityAir = { hazeNear: null, film: false };

/**
 * On by default (#2497); `?cityair=off` is its kill switch: `view`. A low-power
 * device gets the haze and no film: it draws straight to the canvas, with no
 * pass to add to (#206).
 */
export function pickCityAir(search: string, lowPower: boolean): CityAir {
	const raw = new URLSearchParams(search).get('cityair')?.trim().toLowerCase();
	return raw === 'off' ? PLAIN_AIR : { hazeNear: FAR_HAZE_NEAR, film: !lowPower };
}

/** Narkowicz's fit of the ACES curve, on linear light. */
const aces = (x: number) => (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);

/** What scales the curve so displayed white stays white: nothing under it clips. */
export const FILM_WHITE = 1 / aces(FILM_EXPOSURE);

/** One displayed channel, 0..1, through the film curve: filmPass.ts's GLSL, for the tests. */
export function film(c: number): number {
	return Math.min(1, aces(c ** 2.2 * FILM_EXPOSURE) * FILM_WHITE) ** (1 / 2.2);
}
