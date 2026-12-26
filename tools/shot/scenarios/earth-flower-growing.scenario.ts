import { EARTH, type Scenario } from './common.ts';

export const order = 1708;

export default {
	'earth-flower-growing': {
		about:
			'The Flower of Life in the Earth town’s main street (#3227), growing back, half open and unlit',
		query: `${EARTH}&scout=off&shotflower=0:growing`,
		camera: '-71.1:1.3:-2.7,6,200,8',
		frame: 40
	}
} satisfies Record<string, Scenario>;
