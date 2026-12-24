import { EARTH, type Scenario } from './common.ts';

export const order = 1510;

export default {
	'earth-street': {
		about: 'The Earth town (#2889): on foot at the end of its main street, where a run starts',
		query: `${EARTH}`,
		frame: 30
	}
} satisfies Record<string, Scenario>;
