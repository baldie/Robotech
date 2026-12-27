import { EARTH, type Scenario } from './common.ts';

export const order = 1713.5;

export default {
	'earth-flower-wade': {
		about:
			'The pilot pushing through the street’s Flower of Life (#3371), in among its stalks and slowed',
		query: `${EARTH}&scout=off&shotflower=0:ripe`,
		steps: [{ frame: 20, down: ['KeyW'] }],
		frame: 70,
		hud: true
	}
} satisfies Record<string, Scenario>;
