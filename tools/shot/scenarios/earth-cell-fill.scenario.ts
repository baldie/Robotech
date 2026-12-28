import { EARTH, type Scenario } from './common.ts';

export const order = 1592;

export default {
	'earth-cell-fill': {
		about:
			'Back at the Cyclone with a cell of Protoculture (#2897) carried down the main street, about to fill the tank',
		query: `${EARTH.replace('cityseed=5', 'cityseed=4')}&scout=off&shotpilot=-119.4:0:-22.8:0`,
		frameMs: 100,
		steps: [
			{ frame: 3, down: ['KeyF'] },
			{ frame: 4, up: ['KeyF'] },
			{ frame: 5, down: ['KeyW', 'ShiftLeft'] },
			{ frame: 31, up: ['KeyW'], down: ['KeyA'] },
			{ frame: 101, up: ['KeyA'], down: ['KeyS'] },
			{ frame: 105, up: ['KeyS', 'ShiftLeft'] }
		],
		frame: 111,
		hud: true
	}
} satisfies Record<string, Scenario>;
