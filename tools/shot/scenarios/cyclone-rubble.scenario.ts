import { EARTH, type Scenario } from './common.ts';

export const order = 1589;

export default {
	'cyclone-rubble': {
		about: 'The Cyclone flat out over a heap of rubble, thrown off its crest (#3827)',
		// Off the road's end and round to the heap at (422, -58).
		query: `${EARTH}&at=edge&scout=off&shotdrive=whole`,
		steps: [
			{ frame: 5, down: ['ShiftLeft'] },
			{ frame: 80, down: ['KeyD'] },
			{ frame: 122, up: ['KeyD'] }
		],
		frame: 236,
		camera: 'pilot,7,~90,-6'
	}
} satisfies Record<string, Scenario>;
