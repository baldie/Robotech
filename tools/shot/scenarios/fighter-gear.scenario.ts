import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1010;

/** Landed on the boulevard, throttle shut, and stopped by 7 s; 0.1 s a frame. */
const LANDED = `${SHOT_CITY}&at=landing`;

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
	}
} satisfies Record<string, Scenario>;
