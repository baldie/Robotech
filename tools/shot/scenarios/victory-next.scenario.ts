import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 411;

export default {
	'victory-next': {
		about:
			'The Victory choice with Earth on (#2907, Options > Experimental > Earth): Continue to next level between the other two',
		query: `${SHOT_CITY}&at=chase&wave=won&toearth=on`,
		// As `victory-choice`: the stamp at 1.6 s, the choice 0.9 s after.
		frameMs: 50,
		frame: 70,
		hud: true
	}
} satisfies Record<string, Scenario>;
