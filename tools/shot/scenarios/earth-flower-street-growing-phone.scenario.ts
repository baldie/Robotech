import { EARTH, type Scenario } from './common.ts';

export const order = 1711;

export default {
	'earth-flower-street-growing-phone': {
		about:
			'The same one from 60 m down the street (#3227), growing back, half open and unlit, on a phone',
		query: `${EARTH}&scout=off&shotflower=0:growing&shotpilot=-131:0:0:90`,
		frame: 40,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
