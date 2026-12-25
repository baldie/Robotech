import { EARTH, type Scenario } from './common.ts';

export const order = 1592;

export default {
	'earth-cell-fill': {
		about:
			'Back at the Cyclone with a cell of Protoculture (#2897) carried the length of the main street, about to fill the tank',
		query: `${EARTH}&scout=off&shotpilot=-75.4:0:-18:0`,
		frameMs: 100,
		steps: [
			{ frame: 3, down: ['KeyF'] },
			{ frame: 4, up: ['KeyF'] },
			{ frame: 5, down: ['KeyW', 'ShiftLeft'] },
			{ frame: 22, up: ['KeyW'], down: ['KeyA'] },
			{ frame: 144, up: ['KeyA', 'ShiftLeft'] }
		],
		frame: 150,
		hud: true
	}
} satisfies Record<string, Scenario>;
