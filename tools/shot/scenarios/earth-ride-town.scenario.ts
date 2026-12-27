import { EARTH, type Scenario } from './common.ts';

export const order = 1581;

export default {
	'earth-ride-town': {
		about:
			'Riding the Cyclone (#2894) down the main street, leaning into a bend, from its chase seat',
		query: `${EARTH}&shotdrive=whole`,
		steps: [
			{ frame: 5, down: ['ShiftLeft'] },
			{ frame: 88, down: ['KeyA'] },
			{ frame: 94, up: ['KeyA'] },
			{ frame: 95, down: ['KeyD'] }
		],
		frame: 108,
		hud: true
	}
} satisfies Record<string, Scenario>;
