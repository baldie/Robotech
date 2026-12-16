import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 780;

export default {
	'baked-garage-deck': {
		about:
			"Baked collision (#1525): the pilot stood on the parking garage's deck 2, among its columns, beside the ramp lane's handrail (city 5's garage)",
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-229.5:3.55:566:90`,
		frame: 24,
		camera: 'pilot,6,~200,-15'
	}
} satisfies Record<string, Scenario>;
