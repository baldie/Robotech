import { EARTH, type Scenario } from './common.ts';

export const order = 1540;

export default {
	'earth-edge': {
		about:
			"The town's edge facing the longest open ground (#2889): the pose the open view is measured at",
		query: `${EARTH}&at=edge`,
		frame: 30
	}
} satisfies Record<string, Scenario>;
