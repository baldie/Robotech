import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 420;

export default {
	'store-depot': {
		about:
			"The depot's store (#1616, on for everyone #1777; centred, #1723): on foot at the first depot's console (#2176) in the countdown, 9 Protoculture, the four items and their prices",
		query: `${SHOT_CITY}&at=chase&shotpilot=console:depot&shotstore=32:9&death=off`,
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
