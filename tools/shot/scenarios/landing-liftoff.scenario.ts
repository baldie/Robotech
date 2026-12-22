import { SHOT_CITY, GEAR_THROTTLE, type Scenario } from './common.ts';

export const order = 215;

export default {
	'landing-liftoff': {
		about:
			'The landed fighter throttled up again, side on as its wheels leave the boulevard (#2507): the nose comes up on the wheels, no hop',
		query: `${SHOT_CITY}&at=landing`,
		frame: 203,
		steps: [...GEAR_THROTTLE, { frame: 130, up: ['ArrowDown'], down: ['ArrowUp'] }],
		camera: 'craft,15,~90,2'
	}
} satisfies Record<string, Scenario>;
