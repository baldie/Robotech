import { EARTH, type Scenario } from './common.ts';

export const order = 1709;

export default {
	'earth-flower-street-growing': {
		about: 'The same one from 60 m down the street (#3227), growing back, half open and unlit',
		query: `${EARTH}&scout=off&shotflower=0:growing&shotpilot=-131:0:0:90`,
		frame: 40
	}
} satisfies Record<string, Scenario>;
