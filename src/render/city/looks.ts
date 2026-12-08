// How Macross City is drawn (#216), chosen by `?citylook=`. The candidates are
// on the decision card; the default is the shipped guess.
import { PALETTE } from '../../core/city/layout';

type V3 = readonly [number, number, number];

export interface CityLook {
	readonly id: CityLookId;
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

export type CityLookId = 'a' | 'b' | 'c';

const BASE = {
	key: [0.42, 0.85, 0.3] as V3,
	bands: [3, 0.7, 0.93] as V3,
	inkWidth: 1.6,
	inkFade: 1400,
	haze: [0.79, 0.84, 0.87] as V3,
	hazeRange: [250, 2600, 0.55] as V3,
	glass: [0.36, 0.46, 0.62] as V3,
	curtain: [0.55, 0.76, 0.86] as V3,
	windowTint: [0.55, 0.75, 0.95] as V3,
	windowAlpha: 0.1,
	daylight: 1.4
};

export const CITY_LOOKS: Readonly<Record<CityLookId, CityLook>> = {
	// The references' pastels and creams, inked like the cels.
	a: { ...BASE, id: 'a', name: 'Pastel, inked', palette: PALETTE, ink: 1 },
	// The same pastels with no ink: flat-shaded blocks, softer at a distance.
	b: { ...BASE, id: 'b', name: 'Pastel, no ink', palette: PALETTE, ink: 0, bands: [4, 0.68, 0.93] },
	// Louder 1980s colours, inked: more toy-box than the stills.
	c: {
		...BASE,
		id: 'c',
		name: 'Bright, inked',
		ink: 1,
		palette: [
			'#9d8cf0',
			'#5f86e8',
			'#f4dc9a',
			'#f59a5a',
			'#7fd6b0',
			'#7fbff0',
			'#f2b632',
			'#f07c8c',
			'#d2d2c8',
			'#f5f2ea',
			'#a6d65e',
			'#7f96b4'
		]
	}
};

export const DEFAULT_CITY_LOOK: CityLookId = 'a';

export function pickCityLook(search: string): CityLook {
	const value = new URLSearchParams(search).get('citylook')?.trim().toLowerCase();
	return value && Object.hasOwn(CITY_LOOKS, value)
		? CITY_LOOKS[value as CityLookId]
		: CITY_LOOKS[DEFAULT_CITY_LOOK];
}
