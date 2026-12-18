import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 645;

export default {
	'name-entry': {
		about:
			'The high score name entry (#1589, Experimental `?hiscore=on`): 12 grunts down (`?shotkills=12`), MIA in a collapsing building, the stamp, then the score and the name field',
		// As collapse-mia: the block falls 4 s on, the MIA stamp lands, then the entry opens.
		query: `${SHOT_CITY}&at=chase&shotpilot=room:kitchen&shotruin=near:rumbling&shotkills=12&hiscore=on`,
		frameMs: 250,
		frame: 48,
		hud: true
	}
} satisfies Record<string, Scenario>;
