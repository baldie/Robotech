import { EARTH, type Scenario } from './common.ts';

export const order = 1707;

export default {
	'earth-flower-street-torn-phone': {
		about:
			'The same one from 60 m down the street (#3227), just torn, flaring as it calls, on a phone',
		query: `${EARTH}&scout=off&shotflower=0:torn&shotpilot=-131:0:0:90`,
		frame: 60,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
