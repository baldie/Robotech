import { EARTH, type Scenario } from './common.ts';

export const order = 1598;

export default {
	'earth-decoy': {
		about: 'The cell thrown (#2900), cracked and calling where it came down, its light round it',
		query: `${EARTH}&scout=off&shotpilot=-75.4:0:-18:0`,
		steps: [
			{ frame: 20, down: ['KeyF'] },
			{ frame: 24, up: ['KeyF'] },
			{ frame: 30, down: ['KeyW'] },
			{ frame: 90, up: ['KeyW'] },
			{ frame: 110, down: ['KeyF'] },
			{ frame: 140, up: ['KeyF'] }
		],
		frame: 330,
		hud: true
	}
} satisfies Record<string, Scenario>;
