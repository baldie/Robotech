/**
 * The city's air (#2441, Options > Experimental): the distance haze pushed past
 * the near blocks, and a filmic curve over the city's frame. Kept free of
 * Babylon so it can be tested in node; haze.ts and filmPass.ts draw it.
 *
 * The city's own shaders write displayed colours, never tone mapped (the ACES
 * in lighting/index.ts reaches Babylon's materials only), so the curve goes
 * over the finished frame instead.
 *
 * Taste call (colour-lighting): every number is a guess, not yet seen by David
 * (Taste.md).
 */

/** Haze near (m): today's is 90 (looks.ts). The street's height fog scales with it (shader.ts atmosHaze). */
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

export const TODAYS_AIR: CityAir = { hazeNear: null, film: false };

/**
 * `?cityair=far|film`: `view`. Anything else is today's. A low-power device
 * gets no film: it draws straight to the canvas, with no pass to add to (#206).
 */
export function pickCityAir(search: string, lowPower: boolean): CityAir {
	const raw = new URLSearchParams(search).get('cityair')?.trim().toLowerCase();
	if (raw !== 'far' && raw !== 'film') return TODAYS_AIR;
	return { hazeNear: FAR_HAZE_NEAR, film: raw === 'film' && !lowPower };
}

/** Narkowicz's fit of the ACES curve, on linear light. */
const aces = (x: number) => (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);

/** What scales the curve so displayed white stays white: nothing under it clips. */
export const FILM_WHITE = 1 / aces(FILM_EXPOSURE);

/** One displayed channel, 0..1, through the film curve: filmPass.ts's GLSL, for the tests. */
export function film(c: number): number {
	return Math.min(1, aces(c ** 2.2 * FILM_EXPOSURE) * FILM_WHITE) ** (1 / 2.2);
}
