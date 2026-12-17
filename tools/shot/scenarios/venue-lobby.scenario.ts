import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 670;

export default {
	'venue-lobby': {
		about:
			"A lobby's lounge from the venue kit (#1313): two velvet sofas across a marble table, planters, from the pilot's eyes",
		query: `${SHOT_CITY}&at=chase&shotpilot=venue:lobby`,
		frame: 24,
		camera: 'pilot,0,~0,-14'
	}
} satisfies Record<string, Scenario>;
