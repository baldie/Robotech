import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 680;

export default {
	'venue-cafe': {
		about: "A cafe's bistro sets from the venue kit (#1313), from the pilot's eyes",
		query: `${SHOT_CITY}&at=chase&shotpilot=venue:cafe`,
		frame: 24,
		camera: 'pilot,0,~0,-16'
	}
} satisfies Record<string, Scenario>;
