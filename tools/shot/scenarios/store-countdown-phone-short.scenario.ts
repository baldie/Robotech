import { EARTH, LIFT, SHOT_CITY, type Scenario } from './common.ts';

export const order = 902.2;

/** An iPhone 13 or 14 upright with Safari's bars: the store reaches up to the buttons. */
const short = { device: 'phone', viewport: { width: 390, height: 664 }, hud: true } as const;

export default {
	'store-countdown-phone-short': {
		about:
			"The depot's store open between waves in a world, on a short upright phone (#4229): the countdown and Ready under the store, clear of it and the chat",
		query: `${SHOT_CITY}&at=chase&shotpilot=console:depot&shotstore=43:99&death=off&mpghosts=2&mpchatdemo=1`,
		frame: 30,
		steps: LIFT,
		...short
	},
	'earth-store-countdown-phone-short': {
		about:
			"A truck's list open in Earth's lull on a short upright phone (#4229): the countdown and Ready under the list, left of Get on",
		query: `${EARTH}&at=chase&wave=lull&shottruck=0`,
		frame: 90,
		...short
	}
} satisfies Record<string, Scenario>;
