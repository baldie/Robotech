import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1075;

/**
 * Car hop (#2404, Options > Experimental > Car hop): a Guardian walks up the
 * street corner thick with cars (`at=carside`), W held, seen low from its
 * side; with the toggle on the parked cars by its feet jolt up a hand's width
 * at each footfall and settle (the near white SUV, frame 22). `car-hop-off` is today's, the same walk.
 */
const WALK = `${SHOT_CITY}&at=carside&death=off`;
const STEPS = [
	{ frame: 4, down: ['KeyW'] },
	{ frame: 22, up: ['KeyW'] }
];
const SIDE = 'craft,24,~-110,6';

export default {
	'car-hop': {
		about:
			'Car hop (#2404, `?carhop=on`): a Guardian walking past parked cars, each footfall hopping the nearest on their springs',
		query: `${WALK}&carhop=on`,
		frameMs: 48,
		steps: STEPS,
		frame: 22,
		camera: SIDE
	},
	'car-hop-off': {
		about:
			'Car hop off (#2404): the same Guardian walk past the parked cars, today’s, the cars still',
		query: WALK,
		frameMs: 48,
		steps: STEPS,
		frame: 22,
		camera: SIDE
	}
} satisfies Record<string, Scenario>;
