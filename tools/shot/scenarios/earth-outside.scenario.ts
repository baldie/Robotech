import { EARTH, type Scenario } from './common.ts';

export const order = 1530;

export default {
	'earth-outside': {
		about: 'The Earth town from the open ground outside it, looking in (#2889)',
		query: `${EARTH}&at=outside`,
		frame: 30
	}
} satisfies Record<string, Scenario>;
