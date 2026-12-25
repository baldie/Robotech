import { EARTH, type Scenario } from './common.ts';

export const order = 1582;

export default {
	'earth-ride-sand': {
		about: 'The Cyclone (#2894) flat out over open ground, past the end of the road',
		query: `${EARTH}&at=edge&shotdrive=whole`,
		steps: [{ frame: 5, down: ['KeyW', 'ShiftLeft'] }],
		frame: 200,
		hud: true
	}
} satisfies Record<string, Scenario>;
