import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 610;

export default {
	'ruin-falling': {
		about: 'The same building sinking under its dust burst (#581)',
		query: `${SHOT_CITY}&at=towers&shotruin=near:falling`,
		// 200 ms frames, so the run's clock is 6 s on: the 4 s rumble, then 2 s into the sink.
		frameMs: 200,
		frame: 30,
		camera: 'building:near,70,~0,-10'
	}
} satisfies Record<string, Scenario>;
