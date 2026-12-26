import { EARTH, type Scenario } from './common.ts';

export const order = 1700;

export default {
	'earth-flower': {
		about: 'A Flower of Life up through the main street (#3227), ripe: its pod lit at the heart',
		query: `${EARTH}&scout=off&shotflower=0:ripe`,
		camera: '-70.7:1.3:-2.7,6,200,8',
		frame: 40
	}
} satisfies Record<string, Scenario>;
