import { EARTH, type Scenario } from './common.ts';

export const order = 1631;

export default {
	'earth-beam-wall': {
		about: 'A loot beam on a cell of Protoculture in the Earth town (#3185), against a sunlit wall',
		query: `${EARTH}&scout=off&shotpilot=148.6:0:51.1:150`,
		frame: 30
	}
} satisfies Record<string, Scenario>;
