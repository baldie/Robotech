import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 483;

/**
 * City 5's burning car (car-on-fire) rammed by a driven one (#2880): the pilot
 * gets into car 214 (F), floors it (W, Shift) and steers into the burning car
 * about 4.4 s in. Shoved off, it burns on, and blows 12 s from the start.
 */
export default {
	'car-ram-burning': {
		about:
			'A burning parked car rammed by the car the pilot drives (#2880): shoved along, still on fire',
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
			{ frame: 90, up: ['KeyW', 'ShiftLeft'] }
		],
		frame: 130,
		camera: '124:1:278,16,60,-25'
	}
} satisfies Record<string, Scenario>;
