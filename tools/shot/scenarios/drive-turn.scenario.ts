import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1140;

export default {
	'drive-turn': {
		about:
			'A hatchback flung round a right turn (#1342, Drivable cars): the body rolls out of the turn on its springs, wheels on the road',
		// Hatch 343 of city 5 (as drive-stairs), pulled away, then the wheel thrown right.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-918.1:0:337.4:2`,
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['ShiftLeft'] },
			{ frame: 26, down: ['KeyD'] }
		],
		frame: 34,
		// From ahead of it, low, looking back at its nose: the roll reads across the windscreen.
		camera: 'pilot,9,~180,-6'
	}
} satisfies Record<string, Scenario>;
