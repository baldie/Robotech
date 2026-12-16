import { WALKIN_CITY, type Scenario } from './common.ts';

export const order = 860;

export default {
	'walkin-shops-door': {
		about: "At the walk-in shops row's street door (#1381): walking in, over the pilot's shoulder",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:shops_row:door`,
		frameMs: 48,
		steps: [{ frame: 8, down: ['KeyW'] }],
		frame: 20,
		camera: 'pilot,3,~0,-6'
	}
} satisfies Record<string, Scenario>;
