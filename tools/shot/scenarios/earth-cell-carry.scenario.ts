import { EARTH, type Scenario } from './common.ts';

export const order = 1591;

export default {
	'earth-cell-carry': {
		about: 'Walking back with a cell of Protoculture (#2897) in hand, out to the main street',
		query: `${EARTH}&scout=off&shotpilot=129:0:13.8:270`,
		steps: [
			{ frame: 20, down: ['KeyF'] },
			{ frame: 24, up: ['KeyF'] },
			{ frame: 30, down: ['KeyW'] }
		],
		frame: 75,
		hud: true
	}
} satisfies Record<string, Scenario>;
