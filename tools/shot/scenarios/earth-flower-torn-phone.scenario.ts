import { EARTH, type Scenario } from './common.ts';

export const order = 1706;

export default {
	'earth-flower-torn-phone': {
		about:
			'The Flower of Life in the Earth town’s main street (#3227), just torn, flaring as it calls, on a phone',
		query: `${EARTH}&scout=off&shotflower=0:torn`,
		camera: '-71.1:1.3:-2.7,6,200,8',
		frame: 60,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
