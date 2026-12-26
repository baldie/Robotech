import { EARTH, type Scenario } from './common.ts';

export const order = 1703;

export default {
	'earth-flower-torn-phone': {
		about:
			'The same one (#3227) just torn, flaring pink and calling every Invid in town, on a phone',
		query: `${EARTH}&scout=off&shotflower=0:torn`,
		camera: '-70.7:1.3:-2.7,6,200,8',
		frame: 60,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
