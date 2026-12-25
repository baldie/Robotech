import { EARTH, type Scenario } from './common.ts';

export const order = 1545;

export default {
	'earth-yard': {
		about: 'The green middle of the Earth town: long grass and creepers (#2891)',
		query: `${EARTH}&shotpilot=-24:0:-26:35`,
		frame: 30
	},
	'earth-ruins': {
		about: 'Out among the fallen lots round the Earth town, where the grass gives out (#2891)',
		query: `${EARTH}&shotpilot=-216:0:-212:62`,
		frame: 30
	},
	'earth-sand': {
		about: 'On the open sand past the ruins of the Earth town, looking along the dunes (#2891)',
		query: `${EARTH}&shotpilot=-400:0:-300:110`,
		frame: 30
	},
	'earth-far': {
		about: 'Back at the Earth town from far out on the sand (#2891)',
		query: `${EARTH}&shotpilot=-545:0:-330:62`,
		frame: 30
	}
} satisfies Record<string, Scenario>;
