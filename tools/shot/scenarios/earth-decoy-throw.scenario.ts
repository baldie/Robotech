import { EARTH, type Scenario } from './common.ts';

export const order = 1597;

export default {
	'earth-decoy-throw': {
		about:
			'A cell of Protoculture on the belt (#2900), its hold half full, about to be thrown down the street',
		query: `${EARTH}&scout=off&shotpilot=129:0:13.8:270`,
		steps: [
			{ frame: 30, down: ['KeyW'] },
			{ frame: 90, up: ['KeyW'] },
			{ frame: 110, down: ['KeyF'] }
		],
		frame: 124,
		hud: true
	}
} satisfies Record<string, Scenario>;
