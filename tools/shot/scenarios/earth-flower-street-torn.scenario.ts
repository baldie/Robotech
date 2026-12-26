import { EARTH, type Scenario } from './common.ts';

export const order = 1710;

export default {
	'earth-flower-street-torn': {
		about: 'The same one from 60 m off (#3227), torn and calling',
		query: `${EARTH}&scout=off&shotflower=0:torn&shotpilot=-131:0:0:90`,
		frame: 60
	}
} satisfies Record<string, Scenario>;
