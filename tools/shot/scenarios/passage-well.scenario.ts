import { type Scenario } from './common.ts';

export const order = 405;

export default {
	'passage-well': {
		about:
			"The stairwell from a depot's bunker room down to its hangar (#1773, #2421), the pilot's eyes at the top landing's edge: the guard across the second flight's lane, the plated walls, the cable run down the first flight",
		query: `biome=city&cityseed=9&intro=0&at=chase&unhangar=on&death=off&shotpilot=-957.2:-4.5:-582.3:90`,
		frame: 30,
		camera: 'pilot,0,~0,-40'
	}
} satisfies Record<string, Scenario>;
