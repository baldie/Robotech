import { EARTH, type Scenario } from './common.ts';

export const order = 1710;

export default {
	'earth-flower-growing-phone': {
		about:
			'The Flower of Life in the Earth town’s main street (#3227), growing back, half open and unlit, on a phone',
		query: `${EARTH}&scout=off&shotflower=0:growing`,
		camera: '-71.1:1.3:-2.7,6,200,8',
		frame: 40,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
