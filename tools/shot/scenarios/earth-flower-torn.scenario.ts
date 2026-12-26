import { EARTH, type Scenario } from './common.ts';

export const order = 1702;

export default {
	'earth-flower-torn': {
		about: 'The same one (#3227) just torn, flaring pink and calling every Invid in town',
		query: `${EARTH}&scout=off&shotflower=0:torn`,
		camera: '-70.7:1.3:-2.7,6,200,8',
		frame: 60
	}
} satisfies Record<string, Scenario>;
