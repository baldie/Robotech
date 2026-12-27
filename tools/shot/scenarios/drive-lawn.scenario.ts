import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1030;

export default {
	'drive-lawn': {
		about:
			'A van driven at a park (#810, Drivable cars): the pilot gets in on the Use (F, #1383) and floors it at the lawn; the car stops at its kerb, streets and sidewalks only',
		// Van 145 of city 5, parked facing a park's lawn about 35 m off; the pilot beside its driver's door.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:64.3:250`,
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['ShiftLeft'] }
		],
		frame: 110,
		// From over the lawn, back at the car on its kerb.
		camera: 'pilot,14,~160,-28'
	}
} satisfies Record<string, Scenario>;
