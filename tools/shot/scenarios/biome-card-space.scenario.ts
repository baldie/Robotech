import { type Scenario } from './common.ts';

export const order = 4;

export default {
	'biome-card-space': {
		about:
			'The biome card (#1756, on for everyone since #2021): the title, the launch press, then black with Prometheus Deck on it. --at 60 is the deck after the fade',
		query: 'biomecard=on',
		// 48 ms frames, as the visual check's deck shot (#287): the title is slow to step.
		frameMs: 48,
		frame: 20,
		steps: [{ frame: 5, press: ['Space'] }],
		hud: true
	}
} satisfies Record<string, Scenario>;
