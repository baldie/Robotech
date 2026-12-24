import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1010;

/** Landed on the boulevard, throttle shut, and stopped by 7 s; 0.1 s a frame. */
const LANDED = `${SHOT_CITY}&at=landing`;

/** Up at the nose gear's doors, far enough off that the craft does not fade (#1090). */
const NOSE = 'craft,20,~150,12';

export default {
	'fighter-gear': {
		about:
			'The landed Fighter from the side, low, the pilot aboard (#2487): the nose and main tyres on the pavement',
		query: LANDED,
		frameMs: 100,
		frame: 80,
		steps: [{ frame: 1, down: ['ArrowDown'] }],
		camera: 'craft,17,~90,1,-1.4'
	},
	'fighter-gear-out': {
		about:
			'The same parked Fighter once the pilot has climbed out (#2487): still at that height, tyres on the pavement',
		query: LANDED,
		frameMs: 100,
		frame: 95,
		steps: [
			{ frame: 1, down: ['ArrowDown'] },
			{ frame: 75, down: ['KeyF'] },
			{ frame: 76, up: ['KeyF'] }
		],
		camera: 'craft,17,~90,1,-1.4'
	},
	'fighter-gear-up': {
		about:
			'The gear going up from low in front as the Fighter throttles up (#2884): `--frames 5 --every 5` is the strip',
		query: LANDED,
		frameMs: 100,
		frame: 30,
		steps: [{ frame: 1, down: ['ArrowUp'] }],
		camera: NOSE
	},
	'fighter-gear-down': {
		about:
			'The gear coming down from low in front as the Fighter slows over the street (#2884): `--frames 5 --every 5` is the strip',
		query: `${SHOT_CITY}&at=street&death=off`,
		frameMs: 100,
		frame: 40,
		steps: [{ frame: 1, down: ['ArrowDown'] }],
		camera: NOSE
	}
} satisfies Record<string, Scenario>;
