import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 444;

/**
 * Battloid's thruster hop (#705) and the high hop's A/B (#2354, Options >
 * Experimental > Battloid hop): Battloid on the street presses Jump (Space) and
 * is shot from its right at the top of the hop. Today's peaks about 12 m up,
 * 1.7 s in; the high one about 20 m, 1.07 s in.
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
			"Battloid's hop (#705), today's (A): at the top, about 12 m up, 1.7 s in, from its right",
		query: STREET,
		steps: JUMP,
		frame: 112,
		camera: SIDE
	},
	'battloid-hop-high': {
		about:
			"Battloid's high hop (#2354, B, `?hop=high`): at the top, about 20 m up, 1.07 s in, from its right",
		query: `${STREET}&hop=high`,
		steps: JUMP,
		frame: 74,
		camera: SIDE
	}
} satisfies Record<string, Scenario>;
