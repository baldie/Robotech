import { EARTH, type Scenario } from './common.ts';

export const order = 1581;

export default {
	'earth-ride-town': {
		about:
			'Riding the Cyclone (#2894) down the main street, leaning into a bend, from its chase seat',
		query: `${EARTH}&shotdrive=whole`,
		steps: [
			{ frame: 5, down: ['KeyW'] },
			{ frame: 110, down: ['KeyA'] },
			{ frame: 118, up: ['KeyA'] },
			{ frame: 119, down: ['KeyD'] }
		],
		frame: 136,
		hud: true
	}
} satisfies Record<string, Scenario>;
