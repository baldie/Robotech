import { EARTH, type Scenario } from './common.ts';

export const order = 1597;

export default {
	'earth-mine-blast': {
		about: 'A mine (#2901) planted by a house that comes down on it, going off',
		query: `${EARTH}&scout=off&shotmines=on&shotpilot=-184.2:0:1.9:90&shotruin=10:falling`,
		frameMs: 50,
		steps: [
			{ frame: 4, down: ['KeyF'] },
			{ frame: 6, up: ['KeyF'] },
			{ frame: 8, down: ['KeyW', 'KeyA', 'ShiftLeft'] },
			{ frame: 41, up: ['KeyA'] },
			{ frame: 52, up: ['KeyW', 'ShiftLeft'] },
			{ frame: 53, down: ['KeyF'] },
			{ frame: 62, up: ['KeyF'] },
			{ frame: 63, down: ['KeyS', 'ShiftLeft'] }
		],
		frame: 95,
		hud: true
	}
} satisfies Record<string, Scenario>;
