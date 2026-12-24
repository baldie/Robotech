import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 903;

/**
 * Another player's pilot (`?mpghosts=1&mpghostpark=on`, debug) on foot 17 m to
 * the right of yours, doing what yours does: Space, and both are in the air.
 */
export default {
	'mp-jump': {
		about:
			"Another player's pilot on foot, coming down from a jump (#3003): no contact shadow at their boots until they land",
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:64.3:270&mpghosts=1&mpghostpark=on`,
		steps: [
			{ frame: 22, down: ['Space'] },
			{ frame: 24, up: ['Space'] }
		],
		frameMs: 48,
		frame: 29,
		camera: '-719.4:0.8:81.3,6,200,-32'
	}
} satisfies Record<string, Scenario>;
