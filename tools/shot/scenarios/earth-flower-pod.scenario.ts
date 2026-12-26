import { EARTH, type Scenario } from './common.ts';

export const order = 1721;

export default {
	'earth-flower-pod': {
		about: 'The pod in the pilot’s hands (#3227), the torn plant flaring behind it',
		query: `${EARTH}&scout=off&shotflower=0:ripe`,
		steps: [{ frame: 20, down: ['KeyF'] }],
		frame: 160,
		hud: true
	}
} satisfies Record<string, Scenario>;
