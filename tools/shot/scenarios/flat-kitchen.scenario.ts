import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 650;

export default {
	'flat-kitchen': {
		about: "A furnished flat's kitchen (#1290) from the pilot's eyes",
		query: `${SHOT_CITY}&at=chase&shotpilot=room:kitchen`,
		frame: 24,
		camera: 'pilot,0,~0,-12'
	}
} satisfies Record<string, Scenario>;
