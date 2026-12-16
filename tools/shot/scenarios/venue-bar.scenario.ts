import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 710;

export default {
	'venue-bar': {
		about: "A diner's bar and stools from the venue kit (#1313), from a customer's eyes",
		query: `${SHOT_CITY}&at=chase&shotpilot=venue:bar`,
		frame: 24,
		camera: 'pilot,0,~0,-12'
	}
} satisfies Record<string, Scenario>;
