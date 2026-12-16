import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 360;

export default {
	'hangar-hall': {
		about:
			"At the bottom of the U.N. Spacy hangar's lift (#1258, #1478): the Guardian on the hall's floor, the game's own eye behind it in the hall, not out past its wall",
		query: `${SHOT_CITY}&at=chase&unhangar=on&shotlift=1&death=off`,
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
