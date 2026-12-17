import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 630;

export default {
	'ruin-aftermath': {
		about:
			'The same building 35 s after it came down (#1632): the pile burning, its heavy column of smoke',
		query: `${SHOT_CITY}&at=towers&shotruin=near:rubble`,
		// 250 ms frames (the most a frame feeds the core): 35 s on, the burst long gone.
		frameMs: 250,
		frame: 140,
		camera: 'building:near,70,~0,-14'
	}
} satisfies Record<string, Scenario>;
