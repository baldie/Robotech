import { SHOT_CITY, PHONE_UP, type Scenario } from './common.ts';

export const order = 90;

export default {
	'phone-look-down': {
		about:
			"A Battloid on a phone (#1472): the steer finger dragged up, then down past where it landed; the reticle follows it below mid-screen, past the thumb column's top",
		query: `${SHOT_CITY}&at=backtohull`,
		device: 'phone',
		frameMs: 100,
		steps: [
			...PHONE_UP,
			{ frame: 42, touch: { x: 0.5, y: 0.5 } },
			{ frame: 44, touch: { x: 0.5, y: 0.58 } },
			{ frame: 46, touch: { x: 0.5, y: 0.66 } }
		],
		frame: 56,
		hud: true
	}
} satisfies Record<string, Scenario>;
