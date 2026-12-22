import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 421;

export default {
	'store-bunker': {
		about:
			"The store in the bunker (#2176): on foot at the console by the hangar hall's front wall in the countdown, the same list as the depot's",
		query: `${SHOT_CITY}&at=chase&shotpilot=console:bunker&shotstore=32:9&death=off`,
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
