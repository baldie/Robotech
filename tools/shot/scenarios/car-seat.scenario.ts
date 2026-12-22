import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1042;

/** Taxi 136 of city 5, the pilot by its driver's door: in, the door shut. */
const IN = {
	query: `${SHOT_CITY}&at=chase&death=off&shotpilot=19.53:0:-39.99:86.5`,
	frameMs: 48,
	steps: [{ frame: 6, press: ['KeyF'] }],
	frame: 28
};

export default {
	'car-seat-side': {
		about:
			"The taxi's driver from the side (#2461): sat on the cushion, the back clear of the seat's, the fists on the wheel",
		...IN,
		camera: 'pilot,2.6,~90,-14'
	},
	'car-seat-front': {
		about: 'The same driver from the front, through the windscreen (#2461)',
		...IN,
		camera: 'pilot,3.4,~180,-13'
	}
} satisfies Record<string, Scenario>;
