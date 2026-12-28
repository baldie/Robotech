import { EARTH, type Scenario } from './common.ts';

export const order = 1591;

export default {
	'earth-cell-carry': {
		about:
			'Walking back with a cell of Protoculture (#2897, #3436) on the belt, out to the main street',
		query: `${EARTH}&scout=off&shotpilot=129:0:13.8:270`,
		steps: [{ frame: 30, down: ['KeyW'] }],
		frame: 75,
		hud: true
	}
} satisfies Record<string, Scenario>;
