import { EARTH, type Scenario } from './common.ts';

export const order = 1720;

export default {
	'earth-flower-pull': {
		about:
			'A pod being pulled off a Flower of Life (#3227): the ring most of the way round, the vines spread and the light climbing',
		query: `${EARTH}&scout=off&shotflower=0:ripe`,
		steps: [{ frame: 20, down: ['KeyF'] }],
		frame: 110,
		hud: true
	}
} satisfies Record<string, Scenario>;
