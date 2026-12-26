import { EARTH, type Scenario } from './common.ts';

export const order = 1714;

export default {
	'earth-flower-pod': {
		about: 'The pod in the pilot’s hands (#3227), and the torn plant flaring',
		query: `${EARTH}&scout=off&shotflower=0:ripe`,
		steps: [{ frame: 20, down: ['KeyF'] }],
		frame: 160,
		hud: true
	}
} satisfies Record<string, Scenario>;
