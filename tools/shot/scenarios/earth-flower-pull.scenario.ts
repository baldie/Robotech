import { EARTH, type Scenario } from './common.ts';

export const order = 1713;

export default {
	'earth-flower-pull': {
		about:
			'Its pod being pulled off (#3227): the ring most of the way round, the vines back and the light up',
		query: `${EARTH}&scout=off&shotflower=0:ripe`,
		steps: [{ frame: 20, down: ['KeyF'] }],
		frame: 110,
		hud: true
	}
} satisfies Record<string, Scenario>;
