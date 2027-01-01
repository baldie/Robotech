import { LIFT, SHOT_CITY, type Scenario } from './common.ts';

export const order = 902.3;

/** An iPhone 15 on its side with Safari's bars: the thumb column reaches the top plates' height (#4311). */
const short = {
	device: 'phone-landscape',
	viewport: { width: 734, height: 343 },
	hud: true
} as const;

export default {
	'battloid-phone-short-landscape': {
		about:
			'Battloid standing on the street on a short phone on its side (#4311): six buttons, Get out at the foot, Menu and Restart pass left of the column',
		query: `${SHOT_CITY}&at=backtohull`,
		frame: 20,
		steps: LIFT,
		...short
	},
	'endless-phone-short-landscape': {
		about:
			'On foot in a world in an endless wave on a short phone on its side (#4311): the counter top left, clear of Chat, Restart pass and Menu',
		query: `${SHOT_CITY}&at=chase&wave=endless&death=off&shotpilot=-719.4:0:64.3:250&mpghosts=2&mpchatdemo=1`,
		frame: 60,
		steps: LIFT,
		...short
	}
} satisfies Record<string, Scenario>;
