import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1533;

export default {
	'city-window-cleared': {
		about:
			'Macross City: the pilot through a shop window shattered already (#3389), the last of its glass knocked out, the windows beside it still jagged',
		// Building 3 hurt until its glass goes, the pilot in the street before one of its shopfronts.
		query: `${SHOT_CITY}&at=chase&shotpilot=-1092.8:0:-533.36:0&shotruin=3:wounded&shotcam=-1092.8:1.8:-529.4,9,200,6`,
		frameMs: 48,
		steps: [
			{ frame: 30, down: ['KeyW'] },
			{ frame: 37, press: ['Space'] },
			{ frame: 52, up: ['KeyW'] }
		],
		frame: 58
	}
} satisfies Record<string, Scenario>;
