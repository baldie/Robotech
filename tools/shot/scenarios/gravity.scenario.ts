import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 445;

/** Gravity at 2.0x for everybody (#3022): a Battloid fires, hops, and is on its way down. */
export default {
	'gravity-fall': {
		about: 'Gravity at 2.0x (#3022): a Battloid firing, 1.2 s after its hop, from its right',
		query: `${SHOT_CITY}&at=backtohull&death=off`,
		steps: [
			{ frame: 60, down: ['KeyQ'] },
			{ frame: 70, down: ['Space'] },
			{ frame: 74, up: ['Space'] }
		],
		frame: 142,
		camera: 'craft,45,~100,-4'
	}
} satisfies Record<string, Scenario>;
