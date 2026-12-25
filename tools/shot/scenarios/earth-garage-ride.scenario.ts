import { EARTH, type Scenario } from './common.ts';

export const order = 1608;

export default {
	'earth-garage-ride': {
		about: 'On the spare Cyclone (#2902) in its garage, its tank all but dry',
		query: `${EARTH}&scout=off&shotgarage=on&shotpilot=188.9:0:-13.3:270`,
		steps: [{ frame: 118, press: ['KeyF'] }],
		frame: 126,
		frameMs: 48,
		hud: true
	}
} satisfies Record<string, Scenario>;
