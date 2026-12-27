import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1170;

export default {
	'car-slow-down': {
		about:
			'At the wheel of the same van, floored (#1383, #1344): too fast to get out, no car button and no words (#1473)',
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:64.3:250`,
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['ShiftLeft'] }
		],
		frame: 40,
		hud: true
	}
} satisfies Record<string, Scenario>;
