import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 483.5;

/**
 * City 5's small car 117 clipping parked sedan 88 by 27 cm at full speed
 * (#4576): the pilot boards car 117 (F) and floors it straight down the street
 * (Shift). With `?carclip=off` the clip is a full head-on crash (nearly dead,
 * heavy smoke, sedan blasted down the street); by default it scrapes past with
 * sparks, nudges and turns the sedan, and keeps driving.
 */
export default {
	'car-clip': {
		about:
			'A driven small car clipping a parked sedan’s corner at full speed (#4576): scrapes past with sparks instead of crashing head-on',
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-932.07:0:-159.42:92.7`,
		frameMs: 50,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 7, down: ['ShiftLeft'] }
		],
		frame: 60,
		camera: '-891:1:-162,16,115,-22'
	}
} satisfies Record<string, Scenario>;
