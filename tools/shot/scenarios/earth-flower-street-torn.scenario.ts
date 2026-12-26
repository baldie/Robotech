import { EARTH, type Scenario } from './common.ts';

export const order = 1705;

export default {
	'earth-flower-street-torn': {
		about: 'The same one from 60 m down the street (#3227), just torn, flaring as it calls',
		query: `${EARTH}&scout=off&shotflower=0:torn&shotpilot=-131:0:0:90`,
		frame: 60
	}
} satisfies Record<string, Scenario>;
