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
	/**
	 * `?glassfix=off` (#933, debug): the facades' glass open to their far
	 * corners (the shader's GLASS_OPEN_ENDS), as the city was laid out
	 * (`CityLayout.openEnds`, #1980). Absent: closed.
	 */
	readonly openEnds?: true;
	/** City outlines (#2249, sheen.ts, Experimental): the ink thins and cools with distance. */
	readonly inkDepth?: true;
	/** Glass and metal glints (#2249, sheen.ts, Experimental): hard glints of the ceiling's lights. */
	readonly glints?: true;
}

/** The references' pastels and creams, inked like the cels (#242 verdict A). */
export const CITY_LOOK: CityLook = {
	name: 'Pastel, inked',
	palette: PALETTE,
	key: [0.42, 0.85, 0.3],
	bands: [3, 0.7, 0.93],
	ink: 1,
	inkWidth: 1.6,
	// Deep aerial haze (#335, kept by David 2026-12-09): it starts close and
	// builds to a cool, pale daylight at the hold's far end, the ink fading in step.
	inkFade: 900,
	haze: [0.74, 0.84, 0.93],
	hazeRange: [90, 2000, 0.88],
	glass: [0.36, 0.46, 0.62],
	curtain: [0.55, 0.76, 0.86],
	windowTint: [0.55, 0.75, 0.95],
	windowAlpha: 0.1,
	daylight: 1.4
};
