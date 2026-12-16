import { SHOT_CITY, PHONE_UP, type Scenario } from './common.ts';

export const order = 80;

export default {
	'phone-look-up': {
		about:
			'A Battloid on a phone (#1472): the steer finger dragged up and held; the reticle high on the screen. phone-look-down is the same finger brought back down',
		query: `${SHOT_CITY}&at=backtohull`,
		device: 'phone',
		frameMs: 100,
		steps: PHONE_UP,
		frame: 40,
		hud: true
	}
} satisfies Record<string, Scenario>;
