import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 171;

export default {
	// The gear stays up on a fast low pass (#2271): from `?at=street` (16 m up the
	// boulevard at cruise), a dab of nose-down dips the fighter under the 6 m where
	// a craft counts as on its wheels and a dab back levels it there, still far
	// above 70 m/s.
	'gear-skim': {
		about: 'The fighter skimming the boulevard fast and low, its gear kept up above 70 m/s (#2271)',
		query: `${SHOT_CITY}&at=street`,
		frame: 153,
		steps: [
			{ frame: 5, down: ['KeyW'] },
			{ frame: 8, up: ['KeyW'] },
			{ frame: 92, down: ['KeyS'] },
			{ frame: 95, up: ['KeyS'] }
		],
		camera: 'craft,18,~270,6'
	}
} satisfies Record<string, Scenario>;
