import type { Step } from '../../visual/capture.ts';
import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 447;

/**
 * The Battloid's head follows the reticle (#2603, Options > Experimental >
 * Battloid looks at your cursor): stood on the street, the mouse goes left,
 * right or up the towers, seen in its face; from the player's own eye; and on
 * a phone (the lite model), the steering thumb held up and left.
 */
const STREET = `${SHOT_CITY}&at=backtowall&death=off`;
const ON = `${STREET}&headlook=on`;
const mouse = (x: number, y: number): Step[] => [{ frame: 4, mouse: { x, y } }];
const LEFT = mouse(0.2, 0.5);
const RIGHT = mouse(0.8, 0.5);
const UP = mouse(0.5, 0.12);
/** On its head, 2 m over the pivot, from ahead of it: nearer than this the craft fades (#1090). */
const FACE = 'craft,18,~180,-5,2';
const frame = 11;

export default {
	'battloid-look-left': {
		about: 'The Battloid’s head turned to an aim on its left (#2603, `?headlook=on`), in its face',
		query: ON,
		steps: LEFT,
		frame,
		camera: FACE
	},
	'battloid-look-right': {
		about: 'The same head, the aim on its right (#2603)',
		query: ON,
		steps: RIGHT,
		frame,
		camera: FACE
	},
	'battloid-look-up': {
		about: 'The same head, the aim up the towers (#2603)',
		query: ON,
		steps: UP,
		frame,
		camera: FACE
	},
	'battloid-look-off': {
		about: 'Head look off (#2603): the aim on its left, the head as today’s, square on the body',
		query: STREET,
		steps: LEFT,
		frame,
		camera: FACE
	},
	'battloid-look-eye': {
		about: 'The head turned up and left with the reticle (#2603), from the player’s own eye',
		// Stood up out of Guardian in the open lane, where no wall pulls the camera in.
		query: `${SHOT_CITY}&at=guardianstreet&death=off&headlook=on`,
		frameMs: 200,
		steps: [
			{ frame: 2, down: ['KeyX'] },
			{ frame: 5, up: ['KeyX'] },
			{ frame: 15, mouse: { x: 0.25, y: 0.2 } }
		],
		frame: 17
	},
	'battloid-look-phone': {
		about: 'On a phone (#2603): the lite Battloid’s head following the thumb’s reticle up and left',
		query: ON,
		device: 'phone-landscape',
		steps: [
			{ frame: 3, touch: { x: 0.75, y: 0.5 } },
			{ frame: 4, touch: { x: 0.7, y: 0.4 } },
			{ frame: 5, touch: { x: 0.62, y: 0.3 } }
		],
		frame: 14,
		camera: 'craft,21,~180,-5,2'
	}
} satisfies Record<string, Scenario>;
