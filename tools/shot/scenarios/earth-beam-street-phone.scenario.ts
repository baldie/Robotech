import { EARTH, type Scenario } from './common.ts';

export const order = 1637;

export default {
	'earth-beam-street-phone': {
		about:
			'A loot beam on a cell of Protoculture in the Earth town (#3185), on a phone, from down the main street, 75 m off',
		query: `${EARTH}&scout=off&shotpilot=160:0:0:-106`,
		frame: 30,
		hud: true,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
