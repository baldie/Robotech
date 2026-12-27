import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1503;

/** Steering by tilt, the finger lands, holds on boost, then slides right (#2845). */
export default {
	'slide-roll-phone': {
		about:
			'Tilt steering with slide to roll (#2845) on a phone held upright: the boost finger slid right rolls the fighter, and the hint names it',
		query: SHOT_CITY,
		steps: [
			{ frame: 10, touch: { x: 0.4, y: 0.5 } },
			{ frame: 40, touch: { x: 0.7, y: 0.5 } }
		],
		frame: 60,
		hud: true,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
