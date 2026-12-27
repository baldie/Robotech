import type { Scenario } from './common.ts';

export const order = 1148;

/** The car of `tunnel-ramp`, floored: W and the sprint held from the seat, seen from its side, low. */
const FLOORED = {
	query: 'biome=city&cityseed=6&intro=0&at=chase&death=off&shotpilot=-979.4:-18:-6.8:-90',
	frameMs: 48,
	steps: [
		{ frame: 6, press: ['KeyF'] },
		{ frame: 9, down: ['KeyW', 'ShiftLeft'] }
	],
	frame: 163,
	camera: 'pilot,8,~90,-3'
};

export default {
	'car-air': {
		about:
			"A sedan floored out of city 6's tunnel (#3267): off the top of the ramp, its wheels clear of the street",
		...FLOORED
	},
	'car-air-off': {
		about: 'The same with `?carair=off` (#3267): it rolls onto the street, as before',
		...FLOORED,
		query: `${FLOORED.query}&carair=off`
	}
} satisfies Record<string, Scenario>;
