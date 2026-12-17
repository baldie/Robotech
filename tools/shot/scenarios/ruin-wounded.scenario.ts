import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 510;

export default {
	'ruin-wounded': {
		about:
			'A low block of flats over shops, wounded: glass gone, smoke from the windows, its balconies hanging and its awning (#454, #1311), close up',
		// Building 39 of city 5: the nearest with balconies and a shopfront awning.
		query: `${SHOT_CITY}&at=towers&shotruin=39:wounded`,
		// 100 ms frames: 3 s on, the glass coming down.
		frameMs: 100,
		frame: 30,
		camera: 'building:39,24,180,-6'
	}
} satisfies Record<string, Scenario>;
