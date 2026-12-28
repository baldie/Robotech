import { EARTH, type Scenario } from './common.ts';

export const order = 1630;

export default {
	'earth-beam-sky': {
		about:
			'A loot beam on a cell of Protoculture in the Earth town (#3185), against the open sky, at the horizon',
		query: `${EARTH}&scout=off&shotpilot=94:0:-105:112`,
		frame: 30
	}
} satisfies Record<string, Scenario>;
