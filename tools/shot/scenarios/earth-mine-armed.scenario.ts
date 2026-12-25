import { EARTH, type Scenario } from './common.ts';

export const order = 1596;

export default {
	'earth-mine-armed': {
		about: 'A mine (#2901) planted in the street and armed, its light on, the pilot backing off',
		query: `${EARTH}&scout=off&shotpilot=-184.2:0:1.9:90`,
		steps: [
			{ frame: 20, down: ['KeyF'] },
			{ frame: 24, up: ['KeyF'] },
			{ frame: 30, down: ['KeyA'] },
			{ frame: 90, up: ['KeyA'] },
			{ frame: 110, down: ['KeyF'] },
			{ frame: 145, up: ['KeyF'] },
			{ frame: 190, down: ['KeyS'] }
		],
		frame: 225,
		hud: true
	}
} satisfies Record<string, Scenario>;
