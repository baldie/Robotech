import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1505;

const CITY = `${SHOT_CITY}&at=chase&death=off&wingsweep=on`;

/** The wings back on boost (#2978, Options > Experimental), from the game's own chase seat. */
export default {
	'wings-spread': {
		about: 'Wings sweep on boost (#2978) with no boost held: the wings spread, as today',
		query: CITY,
		steps: [{ frame: 2, down: ['ArrowUp'] }],
		frame: 34
	},
	'wings-swept': {
		about: 'Wings sweep on boost (#2978) with boost held: both wings back, missiles with them',
		query: CITY,
		steps: [{ frame: 2, down: ['ArrowUp', 'ShiftLeft'] }],
		frame: 34
	},
	'wings-transform': {
		about:
			'Wings sweep on boost (#2978): Guardian called with the wings back; they ease home as it folds',
		query: CITY,
		steps: [
			{ frame: 2, down: ['ArrowUp', 'ShiftLeft'] },
			{ frame: 30, press: ['KeyX'] }
		],
		frame: 50
	}
} satisfies Record<string, Scenario>;
