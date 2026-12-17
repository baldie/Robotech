import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 700;

export default {
	'venue-counter': {
		about: "Cafe Rosa's counter and cup shelf from the venue kit (#1313), from a customer's eyes",
		// City 1: city 5 has no cafe whose back wall has room for the cup shelf.
		query: `${SHOT_CITY.replace('cityseed=5', 'cityseed=1')}&at=chase&shotpilot=venue:counter`,
		frame: 24,
		camera: 'pilot,0,~0,-12'
	}
} satisfies Record<string, Scenario>;
