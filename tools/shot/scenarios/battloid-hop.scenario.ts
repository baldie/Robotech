import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 444;

/**
 * Battloid's thruster hop (#705), high since #2414 (David's B on #2354):
 * Battloid on the street presses Jump (Space) and is shot from its right at
 * the top of the hop, about 20 m up, 1.07 s in.
 */
const STREET = `${SHOT_CITY}&at=backtohull&death=off`;
const JUMP = [
	{ frame: 10, down: ['Space'] },
	{ frame: 14, up: ['Space'] }
];
const SIDE = 'craft,60,~0,5';

export default {
	'battloid-hop': {
		about:
			"Battloid's high hop (#705, #2354): at the top, about 20 m up, 1.07 s in, from its right",
		query: STREET,
		steps: JUMP,
		frame: 74,
		camera: SIDE
	}
} satisfies Record<string, Scenario>;
