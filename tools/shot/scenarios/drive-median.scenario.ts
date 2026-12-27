import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1031;

export default {
	'drive-median': {
		about:
			"A car driven over the boulevard's grass median (#2840), level with the road: the pilot gets in on the Use, floors it and turns across between two trees",
		// Classic 549 of city 5, left in the boulevard's lane; the pilot beside its driver's door.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-500.7:0:-40:194`,
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['ShiftLeft', 'KeyD'] },
			{ frame: 28, up: ['KeyD'] }
		],
		frame: 57,
		camera: 'pilot,14,~150,-24'
	}
} satisfies Record<string, Scenario>;
