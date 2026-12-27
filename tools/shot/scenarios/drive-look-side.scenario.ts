import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1150;

export default {
	'drive-look-side': {
		about:
			"Driving with the look turned to the side (#1496): the hatchback pulled away, the look turned right with the arrow key and let go, then two seconds more at the wheel; the free look stays off the car's nose, as on foot",
		// Hatch 343 of city 5 (as drive-turn). → held ~0.5 s at 3 rad/s turns the look ~90°.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-918.1:0:337.4:2`,
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['ShiftLeft'] },
			{ frame: 12, down: ['ArrowRight'] },
			{ frame: 23, up: ['ArrowRight'] }
		],
		// About two seconds after the look was let go, still driving.
		frame: 66
	}
} satisfies Record<string, Scenario>;
