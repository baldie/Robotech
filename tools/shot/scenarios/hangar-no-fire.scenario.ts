import { SHOT_CITY, LIFT, type Scenario } from './common.ts';

export const order = 0;

export default {
	'hangar-no-fire': {
		about:
			'No shooting in the U.N. Spacy hangar (#1731, #1763): Guardian parked on the lift in the hall, on a phone; no Fire button, no reticle',
		query: `${SHOT_CITY}&at=chase&unhangar=on&shotlift=1&death=off`,
		frame: 60,
		hud: true,
		device: 'phone',
		steps: LIFT
	}
} satisfies Record<string, Scenario>;
