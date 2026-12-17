import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 560;

export default {
	'ruin-heavy': {
		about:
			'The same block of flats at its heavy damage stage (#1632): fire and smoke from a few windows, from the street',
		query: `${SHOT_CITY}&at=towers&shotruin=39:heavy`,
		// 100 ms frames: 4 s on, the smoke risen.
		frameMs: 100,
		frame: 40,
		camera: 'building:39,40,180,-12'
	}
} satisfies Record<string, Scenario>;
