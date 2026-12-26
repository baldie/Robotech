import { EARTH, type Scenario } from './common.ts';

export const order = 1703;

export default {
	'earth-flower-street-phone': {
		about:
			'The same one from 60 m down the street (#3227), ripe, its pod lit at the heart, on a phone',
		query: `${EARTH}&scout=off&shotflower=0:ripe&shotpilot=-131:0:0:90`,
		frame: 40,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
