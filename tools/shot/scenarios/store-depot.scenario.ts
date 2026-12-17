import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 420;

export default {
	'store-depot': {
		about:
			"The depot's store (#1616, Experimental > Endless economy; centred, #1723): on foot at the first depot's rack in the countdown, 9 Protoculture, the four items and their prices under the rack's Take",
		query: `${SHOT_CITY}&at=chase&economy=on&repairpose=rack&shotstore=32:9&death=off`,
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
