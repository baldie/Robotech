import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 690;

export default {
	'venue-desk': {
		about: "A lobby's curved front desk from the venue kit (#1313), from a visitor's eyes",
		query: `${SHOT_CITY}&at=chase&shotpilot=venue:desk`,
		frame: 24,
		camera: 'pilot,0,~0,-12'
	}
} satisfies Record<string, Scenario>;
