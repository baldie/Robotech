import { EARTH, type Scenario } from './common.ts';

export const order = 1580;

export default {
	'earth-cyclone': {
		about: "The Cyclone's stand-in (#2894) on its stand a few steps from where a run starts",
		query: EARTH,
		frame: 30,
		camera: 'pilot,7,~-35,-14'
	}
} satisfies Record<string, Scenario>;
