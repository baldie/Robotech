import { EARTH, type Scenario } from './common.ts';

export const order = 1609;

export default {
	'earth-truck-bought': {
		about:
			'A bigger tank and a pair of mines bought at a truck (#2903) for scrap (#3438): the bar longer, the mines by the tail',
		query: `${EARTH}&scout=off&shottruck=0`,
		steps: [
			{ frame: 70, down: ['Digit1'] },
			{ frame: 71, up: ['Digit1'] },
			{ frame: 74, down: ['Digit2'] },
			{ frame: 75, up: ['Digit2'] },
			{ frame: 76, down: ['KeyS'] },
			{ frame: 96, up: ['KeyS'] }
		],
		frame: 100,
		hud: true
	}
} satisfies Record<string, Scenario>;
