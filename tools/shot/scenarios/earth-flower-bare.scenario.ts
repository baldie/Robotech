import { EARTH, type Scenario } from './common.ts';

export const order = 1712;

export default {
	'earth-flower-bare': {
		about: 'The same one (#3227) shut and bare, soon after it was torn',
		query: `${EARTH}&scout=off&shotflower=0:bare`,
		camera: '-71.1:1.3:-2.7,6,200,8',
		frame: 40
	}
} satisfies Record<string, Scenario>;
