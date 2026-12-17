import { WALKIN_CITY, type Scenario } from './common.ts';

export const order = 940;

export default {
	'walkin-hall-door': {
		about: "At the walk-in city hall's street door (#1381): walking in, over the pilot's shoulder",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:city_hall:door`,
		frameMs: 48,
		steps: [{ frame: 8, down: ['KeyW'] }],
		frame: 20,
		camera: 'pilot,3,~0,-6'
	}
} satisfies Record<string, Scenario>;
