import { EARTH, type Scenario } from './common.ts';

export const order = 1611;

export default {
	'earth-lull': {
		about:
			'The lull between waves on Earth (#2906): the countdown and Ready, and a truck open for business',
		query: `${EARTH}&at=chase&wave=lull&shottruck=0`,
		frame: 90,
		hud: true
	}
} satisfies Record<string, Scenario>;
