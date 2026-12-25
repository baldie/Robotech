import type { Step } from '../../visual/capture.ts';
import { type Scenario } from './common.ts';

export const order = 1510;

// 48 ms a frame. The launch press lands on frame 5: 4 s of deck move (84
// frames), the nose down for the last second of it, then the catapult.
const GO: Step[] = [{ frame: 5, press: ['Space'] }];
const SIDE = 'craft,17,~90,1,-0.6';

/** The crouch before the catapult (#2980, standard since #3020; `?crouch=off`). */
export default {
	'crouch-off': {
		about: 'Catapult crouch (#2980) off (`?crouch=off`): the Fighter level just before the throw',
		query: 'crouch=off',
		steps: GO,
		frameMs: 48,
		frame: 85,
		camera: SIDE
	},
	'crouch-held': {
		about:
			'Catapult crouch (#2980): the nose down just before the throw, all three tyres on the deck',
		query: '',
		steps: GO,
		frameMs: 48,
		frame: 85,
		camera: SIDE
	},
	'crouch-spring': {
		about: 'Catapult crouch (#2980): the nose past level for a moment as the catapult fires',
		query: '',
		steps: GO,
		frameMs: 48,
		frame: 91,
		camera: SIDE,
		// Reduced motion eases it back with no spring.
		motion: true
	},
	'crouch-seat-off': {
		about:
			'Catapult crouch (#2980) off (`?crouch=off`), from the game’s own eye, 3.2 s into the deck move',
		query: 'crouch=off',
		steps: GO,
		frameMs: 48,
		frame: 72
	},
	'crouch-seat': {
		about:
			'Catapult crouch (#2980), the nose down, from the game’s own eye, 3.2 s into the deck move',
		query: '',
		steps: GO,
		frameMs: 48,
		frame: 72
	}
} satisfies Record<string, Scenario>;
