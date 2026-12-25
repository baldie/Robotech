import { EARTH, type Scenario } from './common.ts';

export const order = 1607;

export default {
	'earth-garage-wreck': {
		about: 'The Cyclone (#2902) burnt out on its side where it blew',
		query: `${EARTH}&scout=off&shotgarage=on&shotpilot=-181.4:0:3.4:180`,
		frame: 125,
		frameMs: 48,
		hud: true
	}
} satisfies Record<string, Scenario>;
