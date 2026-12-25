import { EARTH, type Scenario } from './common.ts';

export const order = 1605;

export default {
	'earth-garage': {
		about: 'The garage across town (#2902), open on the spare Cyclone, from the street before it',
		query: `${EARTH}&scout=off&shotgarage=on&shotpilot=186.5:0:-2:165`,
		frame: 125,
		frameMs: 48,
		hud: true
	}
} satisfies Record<string, Scenario>;
