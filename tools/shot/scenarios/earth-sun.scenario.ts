import { EARTH, type Scenario } from './common.ts';

export const order = 1511;

export default {
	'earth-sun': {
		about: "The Earth town's main street, turned to its low sun (#2890)",
		query: `${EARTH}&shotcam=pilot,5,-30,6`,
		frame: 30
	}
} satisfies Record<string, Scenario>;
