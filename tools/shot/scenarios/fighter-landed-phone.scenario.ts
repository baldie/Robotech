import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 196;

export default {
	'fighter-landed-phone': {
		about:
			"The fighter landed and stopped on the boulevard on a phone, the game's own chase seat behind it (#1841)",
		query: `${SHOT_CITY}&at=landing`,
		frame: 420,
		steps: [{ frame: 1, down: ['ArrowDown'] }],
		hud: true,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
