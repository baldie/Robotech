import { EARTH, type Scenario } from './common.ts';

export const order = 1632;

export default {
	'earth-beam-shade': {
		about:
			'A loot beam on a cell of Protoculture in the Earth town (#3185), in the shade of a house, before its windows',
		query: `${EARTH}&scout=off&shotpilot=127.2:0:-1.5:0`,
		frame: 30
	}
} satisfies Record<string, Scenario>;
