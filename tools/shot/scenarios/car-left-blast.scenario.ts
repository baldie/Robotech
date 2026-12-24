import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 484;

/**
 * City 5's burning car again (car-ram-burning), the car the pilot drove left
 * against it (#2882): they nose up to it once it is shoved off, and get out (F). The
 * burning car blows 12 s from the start, and the one left beside it burns.
 */
export default {
	'car-left-blast': {
		about:
			'A car the pilot drove and left beside a burning one (#2882): that one has blown, and the car left there burns',
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=205.68:0:292.51:87.2`,
		frameMs: 50,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 7, down: ['KeyW', 'ShiftLeft', 'KeyD'] },
			{ frame: 44, up: ['KeyD'] },
			{ frame: 47, down: ['KeyA'] },
			{ frame: 49, up: ['KeyA'] },
			{ frame: 62, down: ['KeyD'] },
			{ frame: 64, up: ['KeyD'] },
			{ frame: 90, up: ['KeyW', 'ShiftLeft'] },
			{ frame: 110, down: ['KeyW'] },
			{ frame: 116, up: ['KeyW'] },
			{ frame: 170, press: ['KeyF'] }
		],
		frame: 262,
		camera: '124:1:278,12,240,-30'
	}
} satisfies Record<string, Scenario>;
