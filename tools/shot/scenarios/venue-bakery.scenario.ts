import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 720;

export default {
	'venue-bakery': {
		about: "A bakery's display counter from the venue kit (#1313), from a customer's eyes",
		query: `${SHOT_CITY}&at=chase&shotpilot=venue:bakery`,
		frame: 24,
		camera: 'pilot,0,~0,-12'
	}
} satisfies Record<string, Scenario>;
