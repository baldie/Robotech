import { EARTH, type Scenario } from './common.ts';

export const order = 1709;

export default {
	'earth-flower-street-phone': {
		about: 'The Flower of Life in the main street (#3227) from 60 m down it, ripe, on a phone',
		query: `${EARTH}&scout=off&shotflower=0:ripe&shotpilot=-131:0:0:90`,
		frame: 40,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
