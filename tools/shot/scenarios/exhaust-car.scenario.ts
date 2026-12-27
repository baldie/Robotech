import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1090;

export default {
	'exhaust-car': {
		about:
			"A hatchback pulling away (#1334): light exhaust from its tailpipe while the throttle gains speed, and the car's shadow on the street",
		// Hatch 343 of city 5, as drive-stairs: in on the Use, floored, shot half a second on.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-918.1:0:337.4:2`,
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['ShiftLeft'] }
		],
		frame: 20,
		// Behind it and off its right, low: the pipe and its trail.
		camera: 'pilot,7,~-35,-14'
	}
} satisfies Record<string, Scenario>;
