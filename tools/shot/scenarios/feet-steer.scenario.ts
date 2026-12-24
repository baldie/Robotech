import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1506;

const CITY = `${SHOT_CITY}&at=chase&death=off&feetsteer=on`;
const SPACE = 'intro=0&feetsteer=on';
/** Behind the tail and a little above, just clear of where the craft fades (render/bodyFade). */
const TAIL = 'craft,22,~12,6';

/** The Fighter's feet steer (#2979, Options > Experimental): nozzles and flames tilt with the stick. */
export default {
	'feet-level': {
		about: 'Feet steer (#2979) with the stick let go: nozzles and flames level, as today',
		query: CITY,
		steps: [{ frame: 2, down: ['ArrowUp'] }],
		frame: 14,
		camera: TAIL
	},
	'feet-pull': {
		about: 'Feet steer (#2979), nose pulled up: both nozzles and their flames tilt up',
		query: CITY,
		steps: [{ frame: 2, down: ['ArrowUp', 'KeyS'] }],
		frame: 14,
		camera: TAIL
	},
	'feet-bank': {
		about: 'Feet steer (#2979), banking right: the right foot tilts up, the left one down',
		query: CITY,
		steps: [{ frame: 2, down: ['ArrowUp', 'ArrowRight'] }],
		frame: 14,
		camera: TAIL
	},
	'feet-turn': {
		about:
			'Feet steer (#2979), turning right and nose up: the feet tilt up only, never sideways (#3002)',
		query: CITY,
		steps: [{ frame: 2, down: ['ArrowUp', 'KeyD', 'KeyS'] }],
		frame: 14,
		camera: TAIL
	},
	'feet-chase': {
		about: 'Feet steer (#2979), nose pulled up, from the game’s own chase seat',
		query: CITY,
		steps: [{ frame: 2, down: ['ArrowUp', 'KeyS'] }],
		frame: 14
	},
	'feet-and-wings': {
		about: 'Feet steer (#2979) with Wings sweep on boost (#2978): a boosted climb, both moving',
		query: `${CITY}&wingsweep=on`,
		steps: [{ frame: 2, down: ['ArrowUp', 'ShiftLeft', 'KeyS'] }],
		frame: 20,
		camera: TAIL
	},
	'feet-transform': {
		about: 'Feet steer (#2979): Guardian called mid-climb; the feet go home as the legs fold',
		query: CITY,
		steps: [
			{ frame: 2, down: ['ArrowUp', 'KeyS'] },
			{ frame: 8, press: ['KeyX'] }
		],
		frame: 24,
		camera: TAIL
	},
	'feet-space': {
		about: 'Feet steer (#2979) in space, nose pulled up: the space model’s nozzles tilt too',
		query: SPACE,
		steps: [{ frame: 2, down: ['ArrowUp', 'KeyS'] }],
		frame: 14,
		camera: TAIL
	}
} satisfies Record<string, Scenario>;
