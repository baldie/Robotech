import { EARTH, type Scenario } from './common.ts';

export const order = 1700;

export default {
	'earth-flower': {
		about:
			'The Flower of Life in the Earth town’s main street (#3227), ripe, its pod lit at the heart',
		query: `${EARTH}&scout=off&shotflower=0:ripe`,
		camera: '-71.1:1.3:-2.7,6,200,8',
		frame: 40
	}
} satisfies Record<string, Scenario>;
