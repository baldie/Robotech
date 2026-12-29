import { EARTH, type Scenario } from './common.ts';

export const order = 1582;

export default {
	'cyclone-radar': {
		about:
			'On foot down the street from the parked Cyclone (#3730): the radar shows the bike in sky-blue with its motorcycle mark, HUD in frame',
		query: `${EARTH}&scout=off&shotpilot=-152:0:6:290`,
		frameMs: 48,
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
