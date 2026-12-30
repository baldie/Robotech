import { EARTH, type Scenario } from './common.ts';

export const order = 1584.5;

/** Transform into armour with max truck upgrades (level 3: 8-missile salvo, 22-tick tank, blue gun), then launch into 8 Scouts (#3439). */
export default {
	'cyclone-salvo-max': {
		about:
			'An upgraded eight-missile salvo from Lunk’s truck (#3439) flying into a bunch of Invid, with the 22-tick tank',
		query: `${EARTH}&saddlegun=off&shotbunch=8:3`,
		steps: [
			{ frame: 2, down: ['KeyX'] },
			{ frame: 4, up: ['KeyX'] },
			{ frame: 70, down: ['KeyZ'] },
			{ frame: 73, up: ['KeyZ'] }
		],
		frame: 112,
		hud: true
	}
} satisfies Record<string, Scenario>;
