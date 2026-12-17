import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 350;

export default {
	'hangar-ride': {
		about:
			"Riding the U.N. Spacy hangar's lift down (#1258, #1478, `?shotlift=`): the Guardian on the deck a third of the way, the game's own eye in the shaft and the hall",
		query: `${SHOT_CITY}&at=chase&unhangar=on&shotlift=0.35&death=off`,
		frame: 20,
		hud: true
	}
} satisfies Record<string, Scenario>;
