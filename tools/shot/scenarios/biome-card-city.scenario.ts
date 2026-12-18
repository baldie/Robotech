import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 2;

export default {
	'biome-card-city': {
		about:
			'The biome card (#1756, on for everyone since #2021): opening in the city, black with City Section 2 on it. --at 140 is the first frame after the fade',
		query: `${SHOT_CITY}&biomecard=on`,
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
