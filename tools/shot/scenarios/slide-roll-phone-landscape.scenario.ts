import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1504;

/** Steering by tilt, the finger lands, holds on boost, then slides right (#2845). */
export default {
	'slide-roll-phone-landscape': {
		about:
			'Tilt steering with slide to roll (#2845) on a phone held sideways: the boost finger slid right rolls the fighter, and the hint names it',
		query: SHOT_CITY,
		steps: [
			{ frame: 10, touch: { x: 0.4, y: 0.5 } },
			{ frame: 40, touch: { x: 0.55, y: 0.5 } }
		],
		frame: 60,
		hud: true,
		device: 'phone-landscape'
	}
} satisfies Record<string, Scenario>;
