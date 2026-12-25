import { EARTH, type Scenario } from './common.ts';

export const order = 1594;

export default {
	'earth-mine': {
		about: 'The two mines (#2901) lying by the Cyclone where a run of the Earth town starts',
		query: `${EARTH}&scout=off&shotmines=on`,
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
