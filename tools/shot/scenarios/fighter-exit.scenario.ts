import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 195;

export default {
	'fighter-exit': {
		about:
			'Exited on foot beside the landed Fighter on the boulevard: canopy open on its wheels, Get in offered (#2107)',
		query: `${SHOT_CITY}&at=landing`,
		frame: 440,
		steps: [
			{ frame: 1, down: ['ArrowDown'] },
			{ frame: 360, down: ['KeyF'] },
			{ frame: 362, up: ['KeyF'] }
		],
		hud: true
	}
} satisfies Record<string, Scenario>;
