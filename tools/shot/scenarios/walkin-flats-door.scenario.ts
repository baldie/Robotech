import { WALKIN_CITY, type Scenario } from './common.ts';

export const order = 900;

export default {
	'walkin-flats-door': {
		about: "At the walk-in flats's street door (#1381): walking in, over the pilot's shoulder",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:apartments:door`,
		frameMs: 48,
		steps: [{ frame: 8, down: ['KeyW'] }],
		frame: 20,
		camera: 'pilot,3,~0,-6'
	}
} satisfies Record<string, Scenario>;
