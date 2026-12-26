import { EARTH, type Scenario } from './common.ts';

export const order = 1708;

export default {
	'earth-flower-street': {
		about: 'The Flower of Life in the main street (#3227) from 60 m down it, ripe',
		query: `${EARTH}&scout=off&shotflower=0:ripe&shotpilot=-131:0:0:90`,
		frame: 40
	}
} satisfies Record<string, Scenario>;
