import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1000;

export default {
	'fighter-landed-idle': {
		about:
			'The fighter landed and stopped at 0% throttle on the boulevard (#2097): HUD shows THROTTLE 0% and SPEED 0 M/S, rear nozzles must show no thruster flames',
		query: `${SHOT_CITY}&at=landing`,
		frameMs: 100,
		frame: 70,
		steps: [{ frame: 1, down: ['ArrowDown'] }],
		hud: true
	}
} satisfies Record<string, Scenario>;
