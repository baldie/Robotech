import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1060;

export default {
	'drive-stairs': {
		about:
			'A hatchback driven at a flight of stairs up to a terrace (#810): the stairs would take it under the kerb step; the fence stops it at their foot',
		// Hatch 343 of city 5, nose at the stairs about 15 m off.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-918.1:0:337.4:2`,
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['ShiftLeft'] }
		],
		frame: 80,
		camera: 'pilot,26,~200,-40'
	}
} satisfies Record<string, Scenario>;
