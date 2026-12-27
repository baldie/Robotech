import { EARTH, type Scenario } from './common.ts';

export const order = 1719;

export default {
	'earth-birds-up': {
		about: 'The Cyclone started beside them (#3239): the flock bursts off the roof',
		query: `${EARTH}&scout=off&birds=on&shotpilot=-181.5:0:-2.5:0`,
		steps: [
			{ frame: 20, down: ['KeyF'] },
			{ frame: 22, up: ['KeyF'] }
		],
		frame: 90
	}
} satisfies Record<string, Scenario>;
