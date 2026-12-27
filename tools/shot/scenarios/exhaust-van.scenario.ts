import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1100;

export default {
	'exhaust-van': {
		about:
			"A van pulling away (#1334): heavier, darker exhaust than a car's while the throttle gains speed, and its shadow on the street",
		// Van 145 of city 5, as drive-lawn: in on the Use, floored, shot 0.8 s on.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:64.3:250`,
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['ShiftLeft'] }
		],
		frame: 26,
		camera: 'pilot,8,~-35,-14'
	}
} satisfies Record<string, Scenario>;
