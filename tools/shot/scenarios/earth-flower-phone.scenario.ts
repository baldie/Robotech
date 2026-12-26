import { EARTH, type Scenario } from './common.ts';

export const order = 1701;

export default {
	'earth-flower-phone': {
		about:
			'A Flower of Life up through the main street (#3227), ripe: its pod lit at the heart, on a phone',
		query: `${EARTH}&scout=off&shotflower=0:ripe`,
		camera: '-70.7:1.3:-2.7,6,200,8',
		frame: 40,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
