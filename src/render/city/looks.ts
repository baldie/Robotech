// How Macross City is drawn (#216). One look: pastel, inked (#242 verdict A).
import { PALETTE } from '../../core/city/layout';
import type { CityLights } from './cityLights';
import { CITY_SUN } from './citySun';
import type { CityRough } from './roughness';

type V3 = readonly [number, number, number];

export interface CityLook {
	readonly name: string;
	/** Building colours, '#rrggbb', indexed like core's PALETTE. */
	readonly palette: readonly string[];
	/** Toward the light: the ceiling's daylight, high and off the axes (citySun.ts). */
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
	/**
	 * The hold's air (#2248, Ceiling light shafts in Options > Experimental):
	 * height fog under the haze and the ceiling lights' glow. Absent: as before.
	 */
	readonly atmosphere?: Atmosphere;
	/** City outlines (#2249, sheen.ts, standard in the city since #2414): the ink thins and cools with distance. */
	readonly inkDepth?: true;
	/** Glints on glass and car roofs (#2415, sheen.ts): false when the player turned them off (#2445). Absent: drawn. */
	readonly glints?: false;
	/** City lights (#2443, cityLights.ts): warm windows, street lamps and roof lights. Absent: `?citylights=off` (debug, #2769). */
	readonly lights?: CityLights;
	/** Rough and smooth patches on the street's asphalt and concrete (#2444, roughness.ts). Absent: flat, turned off (#2445). */
	readonly rough?: CityRough;
	/** An open place's sun (#2890, townLight.ts): its colour, and its shade's. Absent: the ceiling's white daylight. */
	readonly sun?: SunLight;
	/** Its world ends in the sandstorm (#3445, sky/stormEdge): what is out there runs into the horizon. */
	readonly edge?: true;
}

/** What a low sun does to a colour: multiplied in. */
export interface SunLight {
	readonly lit: V3;
	readonly shade: V3;
	/** The most light a shadowed face keeps, 0-1. */
	readonly keep: number;
}

/** The hold's air (#2248): shader.ts ATMOS_DECL reads it as the `atmos` uniform. */
export interface Atmosphere {
	/** 0-1: the height fog's most, at the street and far enough off. */
	readonly fog: number;
	/** Metres: the fog thins to about a third this high up. */
	readonly fogHeight: number;
	/** 0-1: how far a ceiling light cuts through the haze, burning white (bloom's threshold, #1248's lights only). */
	readonly lampGlow: number;
}

/** The references' pastels and creams, inked like the cels (#242 verdict A). */
export const CITY_LOOK: CityLook = {
	name: 'Pastel, inked',
	palette: PALETTE,
	key: CITY_SUN,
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
