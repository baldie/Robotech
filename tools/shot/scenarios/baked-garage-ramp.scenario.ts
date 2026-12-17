import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 770;

export default {
	'baked-garage-ramp': {
		about:
			"Baked collision (#1525): the pilot walks up the parking garage's ramp from its ground floor to deck 2 (city 5's garage), on the wedges baked from its model. Add --frames for the climb",
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-225.46:0.25:549.6:0`,
		frameMs: 100,
		steps: [{ frame: 6, down: ['KeyW'] }],
		frame: 70,
		camera: 'pilot,5,~150,-18'
	}
} satisfies Record<string, Scenario>;
