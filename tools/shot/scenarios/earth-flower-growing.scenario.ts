import { EARTH, type Scenario } from './common.ts';

export const order = 1704;

export default {
	'earth-flower-growing': {
		about: 'The same one (#3227) growing back: half open, its pod still small and dark',
		query: `${EARTH}&scout=off&shotflower=0:growing`,
		camera: '-70.7:1.3:-2.7,6,200,8',
		frame: 40
	}
} satisfies Record<string, Scenario>;
