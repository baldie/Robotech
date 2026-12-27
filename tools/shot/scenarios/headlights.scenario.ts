import type { Scenario } from './common.ts';

export const order = 1145;

/** A taxi stopped in city 4's tunnel (city 5's has none), the pilot by its driver's door. */
const TAXI = 'biome=city&cityseed=4&intro=0&at=chase&death=off&shotpilot=-238:-18:-45.9:-90';
const IN = { frame: 6, press: ['KeyF'] };

export default {
	headlights: {
		about: "A taxi's headlights on the tunnel's road and lane paint, stopped (#2461)",
		query: TAXI,
		frameMs: 48,
		steps: [IN],
		frame: 28
	},
	'headlights-drive': {
		about: 'The same taxi driving down the tunnel (#2461): the light keeps ahead of it',
		query: TAXI,
		frameMs: 48,
		steps: [IN, { frame: 9, down: ['ShiftLeft'] }],
		frame: 49
	},
	'headlights-turn': {
		about: 'The same taxi turning across the lanes (#2461): the light turns with it',
		query: TAXI,
		frameMs: 48,
		steps: [IN, { frame: 9, down: ['ShiftLeft'] }, { frame: 32, down: ['KeyA'] }],
		frame: 43,
		// From high behind it, to see where the light falls.
		camera: 'pilot,16,~20,-32'
	}
} satisfies Record<string, Scenario>;
