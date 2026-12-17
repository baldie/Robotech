import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 520;

export default {
	'ruin-light': {
		about:
			'The same block of flats at its light damage stage (#1632): light smoke from its top windows, from the street',
		query: `${SHOT_CITY}&at=towers&shotruin=39:light`,
		// 100 ms frames: 4 s on, the smoke risen.
		frameMs: 100,
		frame: 40,
		camera: 'building:39,40,180,-12'
	}
} satisfies Record<string, Scenario>;
