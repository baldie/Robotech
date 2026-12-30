import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 615;

export default {
	'garage-fallen': {
		about:
			'The parking garage brought down (#3969), its dust thinned: the fast car from its roof lies on the rubble',
		query: `${SHOT_CITY}&at=towers&shotruin=293:rubble`,
		// 200 ms frames: half a minute on, most of its smoke gone.
		frameMs: 200,
		frame: 150,
		camera: '-236.9:4:567,20,40,-14'
	}
} satisfies Record<string, Scenario>;
