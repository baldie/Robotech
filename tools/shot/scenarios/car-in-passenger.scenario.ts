import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1050;

export default {
	'car-in-passenger': {
		about:
			"Into the same car on the passenger's side (#1333): the open door shuts, the pilot sits in the passenger's seat, no key turned; Accelerate does nothing",
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-11.91:0:-556.32:244.4`,
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['ShiftLeft'] }
		],
		frame: 28,
		camera: 'pilot,5,~150,-50'
	}
} satisfies Record<string, Scenario>;
