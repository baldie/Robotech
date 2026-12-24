import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 908;

export default {
	'mp-pilot-lamp': {
		about: "Another player's pilot under a street lamp (#3016), 17 m to the right of yours",
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-711.5:0.25:48.5:270&mpghosts=1&mpghostpark=on`,
		frameMs: 48,
		frame: 34,
		camera: '-711.5:1:65.5,4.5,-35,-8'
	}
} satisfies Record<string, Scenario>;
