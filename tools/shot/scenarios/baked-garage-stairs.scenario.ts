import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 785;

export default {
	'baked-garage-stairs': {
		about:
			"Baked collision (#1858): the pilot walks from the parking garage's roof deck down its stair core's top flight (city 5's garage). Add --frames for the descent",
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-240.98:6.85:549.4:0`,
		frameMs: 100,
		steps: [{ frame: 6, down: ['KeyW'] }],
		frame: 9,
		camera: 'pilot,5,~150,-25'
	}
} satisfies Record<string, Scenario>;
