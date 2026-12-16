import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 620;

export default {
	'ruin-rubble': {
		about: 'The same building come down: the burning pile on its footprint',
		query: `${SHOT_CITY}&at=towers&shotruin=near:rubble`,
		// 250 ms frames (the most a frame feeds the core, core/loop MAX_FRAME_MS): 9 s on, settled.
		frameMs: 250,
		frame: 36,
		camera: 'building:near,60,~0,-18'
	}
} satisfies Record<string, Scenario>;
