import { EARTH, type Scenario } from './common.ts';

export const order = 1550;

export default {
	'earth-wreck': {
		about: "A house of the Earth town brought down (#2889), as the city's are",
		query: `${EARTH}&shotruin=near:rubble`,
		// 100 ms frames: down by 7.5 s, and most of its dust gone.
		frameMs: 100,
		frame: 110
	}
} satisfies Record<string, Scenario>;
