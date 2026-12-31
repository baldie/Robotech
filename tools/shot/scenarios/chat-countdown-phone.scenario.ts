import { LIFT, SHOT_CITY, type Scenario } from './common.ts';

export const order = 902.1;

export default {
	'chat-countdown-phone': {
		about:
			'In a world on a phone (#4229): the countdown and the wave pips clear of the Chat plate under Menu, Restart pass and the radar',
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:64.3:250&mpghosts=2&mpchatdemo=1&shotstore=45:20`,
		device: 'phone',
		frameMs: 48,
		frame: 26,
		hud: true,
		steps: LIFT
	},
	'earth-wave-phone': {
		about:
			'A wave running on Earth on an upright phone (#4229): the wave pips clear of Restart pass',
		query: 'biome=earth&cityseed=5&intro=0&at=chase&wave=1',
		device: 'phone',
		frame: 90,
		hud: true
	}
} satisfies Record<string, Scenario>;
