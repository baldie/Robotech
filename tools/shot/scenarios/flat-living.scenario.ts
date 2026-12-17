import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 660;

export default {
	'flat-living': {
		about: "A furnished flat's living room (#1290) from the pilot's eyes",
		query: `${SHOT_CITY}&at=chase&shotpilot=room:living`,
		frame: 24,
		camera: 'pilot,0,~0,-12'
	}
} satisfies Record<string, Scenario>;
