import { EARTH, type Scenario } from './common.ts';

export const order = 1550;

export default {
	'earth-wreck': {
		about: "A house of the Earth town brought down (#2889), as the city's are",
		query: `${EARTH}&at=wreck&shotruin=near:rubble`,
		frame: 30
	}
} satisfies Record<string, Scenario>;
