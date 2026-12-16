import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 580;

export default {
	'ruin-lastleg': {
		about:
			'The same block of flats at its lastleg damage stage (#1632): its last leg: every window gone, fire on every floor, from the street',
		query: `${SHOT_CITY}&at=towers&shotruin=39:lastleg`,
		// 100 ms frames: 4 s on, the smoke risen.
		frameMs: 100,
		frame: 40,
		camera: 'building:39,40,180,-12'
	}
} satisfies Record<string, Scenario>;
