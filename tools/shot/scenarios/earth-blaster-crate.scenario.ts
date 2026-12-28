import { EARTH, type Scenario } from './common.ts';

export const order = 1533;

export default {
	'earth-blaster-crate': {
		about: 'A crate the hand blaster broke (#2896), beside a house of the Earth town',
		query: `${EARTH}&shotpilot=-171.9:0:2.5:0&shotcam=-171.8:0.4:15.9,4,20,-14`,
		steps: [{ frame: 6, press: ['KeyZ'] }],
		frame: 14,
		frameMs: 48,
		hud: true
	}
} satisfies Record<string, Scenario>;
