import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 100;

export default {
	'phone-foot': {
		about:
			'On foot on a phone (#1477): the touch HUD with the radar small, top left, no finger on it. phone-radar is the same moment with a finger on it',
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:64.3:250`,
		device: 'phone',
		frameMs: 48,
		frame: 40,
		hud: true
	}
} satisfies Record<string, Scenario>;
