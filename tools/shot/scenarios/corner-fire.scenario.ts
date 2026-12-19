import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1000;

export default {
	'corner-fire': {
		about:
			'Battloid behind a building corner firing (#2108): over-the-shoulder camera sees past the corner while the gun pod is behind the wall; rounds must hit the wall, not pass through the corner',
		query: `${SHOT_CITY}&at=reach&death=off`,
		frameMs: 48,
		steps: [
			{ frame: 2, down: ['KeyS', 'KeyD'] },
			{ frame: 22, up: ['KeyS'] },
			{ frame: 29, up: ['KeyD'] },
			{ frame: 38, down: ['KeyQ'] }
		],
		frame: 40
	}
} satisfies Record<string, Scenario>;
