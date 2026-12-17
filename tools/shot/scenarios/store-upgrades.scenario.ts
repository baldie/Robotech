import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 441;

export default {
	'store-upgrades': {
		about:
			"The depot's store mid-run (#1822, Experimental > Endless economy): on foot at the first depot's rack in the countdown, 24 Protoculture, rate of fire 2/3, capacity 1/3, damage maxed, armour 0/3: each line's level and next price, two lines a row under the rack's Take",
		query: `${SHOT_CITY}&at=chase&economy=on&repairpose=rack&shotstore=32:24:2130&death=off`,
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
