import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 370;

export default {
	'hangar-parked': {
		about:
			"Parked on the U.N. Spacy hangar's lift in the hall (#1490), no Zentradi near so the lights are green: the prompt's tap F gets out, hold F raises the lift",
		query: `${SHOT_CITY}&at=chase&unhangar=on&shotlift=1&death=off&waves=off&roam=off`,
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
