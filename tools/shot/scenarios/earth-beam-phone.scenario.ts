import { EARTH, type Scenario } from './common.ts';

export const order = 1634;

export default {
	'earth-beam-phone': {
		about:
			'A loot beam on a cell of Protoculture in the Earth town (#3185), on a phone, against the open sky',
		query: `${EARTH}&scout=off&shotpilot=94:0:-105:112`,
		frame: 30,
		hud: true,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
