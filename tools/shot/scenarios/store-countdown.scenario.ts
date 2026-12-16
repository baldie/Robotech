import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 460;

export default {
	'store-countdown': {
		about:
			'The countdown between waves (#1616): the first wave cleared, "Next wave 0:41" under the pips, Ready, and the Protoculture held',
		query: `${SHOT_CITY}&at=chase&economy=on&shotstore=41:4&death=off`,
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
