import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 390;

export default {
	'hangar-out': {
		about:
			"Out of the Veritech parked on the U.N. Spacy hangar's lift in the hall (#1490): a tap of F got out, the pilot on foot on the hall's floor beside it",
		query: `${SHOT_CITY}&at=chase&unhangar=on&shotlift=1&death=off`,
		steps: [{ frame: 30, press: ['KeyF'] }],
		frame: 60,
		camera: 'pilot,16,~150,-12',
		hud: true
	}
} satisfies Record<string, Scenario>;
