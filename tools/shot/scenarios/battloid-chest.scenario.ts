import type { Step } from '../../visual/capture.ts';
import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 446;

/**
 * The Battloid's chest from low in front (#2884): the nose gear's doors fold
 * down with the nose, by either way up into Battloid. 0.2 s a frame.
 */
const HOLD: Step[] = [
	{ frame: 2, down: ['KeyX'] },
	{ frame: 5, up: ['KeyX'] }
];
/** From the street, off its right front, up at the chest. */
const CHEST = 'craft,20,~150,25,2';

export default {
	'battloid-chest-guardian': {
		about: 'The Battloid’s chest from low in front, stood up out of Guardian (#2884)',
		query: `${SHOT_CITY}&at=guardianstreet&death=off`,
		frameMs: 200,
		steps: HOLD,
		frame: 16,
		camera: CHEST
	},
	'battloid-chest-fighter': {
		about: 'The same chest, the hold taken from Fighter through Guardian (#2884)',
		query: `${SHOT_CITY}&at=street&death=off`,
		frameMs: 200,
		steps: HOLD,
		frame: 40,
		camera: CHEST
	}
} satisfies Record<string, Scenario>;
