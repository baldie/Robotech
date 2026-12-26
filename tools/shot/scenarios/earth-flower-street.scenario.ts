import { EARTH, type Scenario } from './common.ts';

export const order = 1701;

export default {
	'earth-flower-street': {
		about: 'The same one from 60 m down the street (#3227), ripe, its pod lit at the heart',
		query: `${EARTH}&scout=off&shotflower=0:ripe&shotpilot=-131:0:0:90`,
		frame: 40
	}
} satisfies Record<string, Scenario>;
