import { EARTH, type Scenario } from './common.ts';

export const order = 1589;

export default {
	'cyclone-rubble': {
		about: 'The Cyclone flat out over a heap of rubble, thrown off its crest (#3827)',
		// Off the road's end and round to the heap at (268, -50).
		query: `${EARTH}&at=edge&scout=off&shotdrive=whole`,
		steps: [
			{ frame: 5, down: ['ShiftLeft'] },
			{ frame: 60, down: ['KeyD'] },
			{ frame: 102, up: ['KeyD'] }
		],
		frame: 194,
		camera: 'pilot,7,~90,-6'
	}
} satisfies Record<string, Scenario>;
