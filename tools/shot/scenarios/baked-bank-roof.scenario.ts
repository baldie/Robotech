import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 790;

export default {
	'baked-bank-roof': {
		about:
			"Baked collision (#1525): the pilot on the bank's roof, inside its parapet, at the roof's drawn height (city 5's bank; the hand-made box stood him on the parapet's top)",
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-391.5:8.27:-317.8:0`,
		frame: 24,
		camera: 'pilot,6,~160,-25'
	}
} satisfies Record<string, Scenario>;
