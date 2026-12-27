import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1065;

export default {
	'drive-park': {
		about:
			'A van driven at a park (#3314): its lawn is under the kerb step and would take it; the fence stops it at the grass, the paths beside it open',
		// Van 337 of city 5, nose at the lawn about 15 m off.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-930.7:0:-294.2:3.2`,
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['ShiftLeft'] }
		],
		frame: 110,
		camera: 'pilot,26,~200,-40'
	}
} satisfies Record<string, Scenario>;
