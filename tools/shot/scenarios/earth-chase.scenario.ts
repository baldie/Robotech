import { EARTH, type Scenario } from './common.ts';

export const order = 1610;

export default {
	'earth-chase': {
		about:
			'A played run of the Earth town as it opens (#2906): riding in from outside the ruins, hunted, the wave counter up',
		query: `${EARTH}&at=chase`,
		steps: [{ frame: 2, down: ['KeyW'] }],
		frame: 60,
		hud: true
	}
} satisfies Record<string, Scenario>;
