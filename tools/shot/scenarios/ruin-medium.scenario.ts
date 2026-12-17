import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 540;

export default {
	'ruin-medium': {
		about:
			'The same block of flats at its medium damage stage (#1632): heavy smoke from its top windows, from the street',
		query: `${SHOT_CITY}&at=towers&shotruin=39:medium`,
		// 100 ms frames: 4 s on, the smoke risen.
		frameMs: 100,
		frame: 40,
		camera: 'building:39,40,180,-12'
	}
} satisfies Record<string, Scenario>;
