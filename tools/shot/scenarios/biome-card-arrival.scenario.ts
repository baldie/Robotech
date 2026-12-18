import { type Scenario } from './common.ts';

export const order = 5;

export default {
	'biome-card-arrival': {
		about:
			'The biome card on the space-to-city handoff (#2006): lined up on the breach, flown in by the autopilot, the doors shut, then black with City Section 2 on it',
		query: 'biomecard=on&intro=0&at=breach&mission=entry',
		frameMs: 100,
		frame: 200,
		hud: true
	}
} satisfies Record<string, Scenario>;
