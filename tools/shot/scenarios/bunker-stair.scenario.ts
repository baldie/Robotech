import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 730;

export default {
	'bunker-stair': {
		about:
			"The stair down into a depot's bunker, looking up at the ground-level edge (#1306), the pilot's eyes",
		query: `${SHOT_CITY}&at=chase&repair=on&shotpilot=bunker:stair`,
		frame: 24,
		camera: 'pilot,0,~0,0'
	}
} satisfies Record<string, Scenario>;
