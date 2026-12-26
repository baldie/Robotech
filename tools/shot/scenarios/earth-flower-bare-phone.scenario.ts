import { EARTH, type Scenario } from './common.ts';

export const order = 1707;

export default {
	'earth-flower-bare-phone': {
		about: 'The same one (#3227) shut and bare, soon after it was torn, on a phone',
		query: `${EARTH}&scout=off&shotflower=0:bare`,
		camera: '-70.7:1.3:-2.7,6,200,8',
		frame: 40,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
