import { EARTH, type Scenario } from './common.ts';

export const order = 1607;

export default {
	'earth-truck-open': {
		about: 'The Cyclone stopped at the back of a truck (#2903), its tailgate down and its list up',
		query: `${EARTH}&scout=off&shottruck=0`,
		steps: [
			{ frame: 4, down: ['KeyF'] },
			{ frame: 6, up: ['KeyF'] }
		],
		frame: 90,
		hud: true
	}
} satisfies Record<string, Scenario>;
