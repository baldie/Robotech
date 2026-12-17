import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 194;

export default {
	// Landed and stopped, the game's own eye (#1841): the throttle held shut, it brakes to
	// a stop on the boulevard; the chase seat must be behind and above it, not on its pivot.
	'fighter-landed': {
		about:
			"The fighter landed and stopped on the boulevard, the game's own chase seat behind it (#1841)",
		query: `${SHOT_CITY}&at=landing`,
		frame: 420,
		steps: [{ frame: 1, down: ['ArrowDown'] }],
		hud: true
	}
} satisfies Record<string, Scenario>;
