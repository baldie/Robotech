import { EARTH, type Scenario } from './common.ts';

export const order = 1595;

export default {
	'earth-mine-plant': {
		about: 'A mine (#2901) in the pilot’s hand, its hold half full, about to be planted',
		query: `${EARTH}&scout=off&shotmines=on&shotpilot=-184.2:0:1.9:90`,
		steps: [
			{ frame: 20, down: ['KeyF'] },
			{ frame: 24, up: ['KeyF'] },
			{ frame: 30, down: ['KeyA'] },
			{ frame: 90, up: ['KeyA'] },
			{ frame: 110, down: ['KeyF'] }
		],
		frame: 124,
		hud: true
	}
} satisfies Record<string, Scenario>;
