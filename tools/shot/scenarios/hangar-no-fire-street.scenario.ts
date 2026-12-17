import { SHOT_CITY, LIFT, type Scenario } from './common.ts';

export const order = 1;

export default {
	'hangar-no-fire-street': {
		about:
			'The same Guardian back up on the street (#1731), on a phone, for comparison: Fire shows again',
		query: `${SHOT_CITY}&at=backtohull&unhangar=on&death=off`,
		frame: 60,
		hud: true,
		device: 'phone',
		steps: LIFT
	}
} satisfies Record<string, Scenario>;
