import type { Scenario } from './common.ts';

export const order = 1147;

export default {
	'tunnel-ramp': {
		about:
			"A sedan driven up city 6's tunnel ramp (#2676): its wheels on the road, the pilot in it",
		// Parked nose to the west mouth, the pilot by its driver's door.
		query: 'biome=city&cityseed=6&intro=0&at=chase&death=off&shotpilot=-979.4:-18:-6.8:-90',
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['ShiftLeft'] }
		],
		frame: 105,
		// From its side, low.
		camera: 'pilot,7,~90,-6'
	}
} satisfies Record<string, Scenario>;
