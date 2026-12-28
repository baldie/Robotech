import { EARTH, type Scenario } from './common.ts';

export const order = 1636;

export default {
	'earth-beam-shade-phone': {
		about:
			'A loot beam on a cell of Protoculture in the Earth town (#3185), on a phone, in the shade of a house',
		query: `${EARTH}&scout=off&shotpilot=127.2:0:-1.5:0`,
		frame: 30,
		hud: true,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
