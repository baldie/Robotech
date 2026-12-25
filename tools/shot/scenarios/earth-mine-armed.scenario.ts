import { EARTH, type Scenario } from './common.ts';

export const order = 1596;

export default {
	'earth-mine-armed': {
		about: 'A mine (#2901) planted in the street and armed, its light on, the pilot backing off',
		query: `${EARTH}&scout=off&shotmines=on&shotpilot=-184.2:0:1.9:90`,
		frameMs: 50,
		steps: [
			{ frame: 4, down: ['KeyF'] },
			{ frame: 6, up: ['KeyF'] },
			{ frame: 10, down: ['KeyF'] },
			{ frame: 20, up: ['KeyF'] },
			{ frame: 34, down: ['KeyS'] }
		],
		frame: 46,
		hud: true
	}
} satisfies Record<string, Scenario>;
