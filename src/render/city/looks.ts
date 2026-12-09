// How Macross City is drawn (#216). One look: pastel, inked (#242 verdict A).
import { PALETTE } from '../../core/city/layout';

type V3 = readonly [number, number, number];

export interface CityLook {
	readonly name: string;
	/** Building colours, '#rrggbb', indexed like core's PALETTE. */
	readonly palette: readonly string[];
	/** Toward the light: the ceiling's daylight, high and a little off the axes. */
	readonly key: V3;
	/** Light bands: how many, the darkest and the brightest multiplier. */
	readonly bands: V3;
	/** 0-1: how strong the ink lines are. 0 for none. */
	readonly ink: number;
	readonly inkWidth: number;
	/** Metres past which the ink has faded out. */
	readonly inkFade: number;
	readonly haze: V3;
	/** Haze near, far (metres) and its amount at the far end. */
	readonly hazeRange: V3;
	readonly glass: V3;
	readonly curtain: V3;
	readonly windowTint: V3;
	readonly windowAlpha: number;
	/** The hemispheric light that lifts the fighter (PBR) to the city's daylight. */
	readonly daylight: number;
}

/** The references' pastels and creams, inked like the cels (#242 verdict A). */
export const CITY_LOOK: CityLook = {
	name: 'Pastel, inked',
	palette: PALETTE,
	key: [0.42, 0.85, 0.3],
	bands: [3, 0.7, 0.93],
	ink: 1,
	inkWidth: 1.6,
	inkFade: 1400,
	haze: [0.79, 0.84, 0.87],
	hazeRange: [250, 2600, 0.55],
	glass: [0.36, 0.46, 0.62],
	curtain: [0.55, 0.76, 0.86],
	windowTint: [0.55, 0.75, 0.95],
	windowAlpha: 0.1,
	daylight: 1.4
};

/**
 * Deeper distance haze (#335, Options > Experimental > City haze). The same
 * look with the air starting close and building steadily to a cool, pale
 * daylight at the hold's far end, the ink fading in step. Only the haze and
 * the ink's fade differ, so the near street is as crisp as today.
 */
export const CITY_LOOK_HAZY: CityLook = {
	...CITY_LOOK,
	haze: [0.74, 0.84, 0.93],
	hazeRange: [90, 2000, 0.88],
	inkFade: 900
};

/** The look the city is drawn in. */
export function cityLook(hazy: boolean): CityLook {
	return hazy ? CITY_LOOK_HAZY : CITY_LOOK;
}
