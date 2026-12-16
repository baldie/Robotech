import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 380;

export default {
	'hangar-raise-hold': {
		about:
			"Parked on the U.N. Spacy hangar's lift in the hall, F held about 2 s (#1730): the Raise lift chip's ring part-filled toward the ride, the Use's normal hold",
		query: `${SHOT_CITY}&at=chase&unhangar=on&shotlift=1&death=off&waves=off&roam=off`,
		steps: [{ frame: 30, down: ['KeyF'] }],
		frame: 30 + Math.round(2350 / 48),
		frameMs: 48,
		hud: true
	}
} satisfies Record<string, Scenario>;
