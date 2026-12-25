import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 909;

export default {
	'mp-pilot-shade': {
		about: "Another player's pilot in a building's shadow (#3016), 17 m to the right of yours",
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-684:0.25:90:180&mpghosts=1&mpghostpark=on`,
		frameMs: 48,
		frame: 34,
		camera: '-701:1.2:90,4.5,150,-10'
	}
} satisfies Record<string, Scenario>;
