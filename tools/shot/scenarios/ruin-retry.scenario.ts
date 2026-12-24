import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 541;

export default {
	'ruin-retry': {
		about:
			'The same block of flats at its medium damage stage 4 s into a restarted run (#2922): it was smoking when Restart was pressed, and smokes as thickly again',
		query: `${SHOT_CITY}&at=towers&shotruin=39:medium`,
		// 100 ms frames: 12 s of the old run, Restart, then 4 s of the new one.
		frameMs: 100,
		steps: [{ frame: 120, click: '#reset' }],
		frame: 160,
		camera: 'building:39,40,180,-12'
	}
} satisfies Record<string, Scenario>;
