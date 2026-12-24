import { EARTH, type Scenario } from './common.ts';

export const order = 1540;

export default {
	'earth-edge': {
		about:
			"The Earth town's edge, facing the longest open ground (#2889): where Mach measures the open view",
		query: `${EARTH}&at=edge`,
		frame: 30
	}
} satisfies Record<string, Scenario>;
