import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1000;

export default {
	'walkin-bank-walk': {
		about:
			"Walking in the walk-in bank (#1381): across its ground floor, through where its partition stood; the model's own inside walls are cut away at bake",
		query: `${SHOT_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:bank:walk`,
		frameMs: 48,
		steps: [{ frame: 8, down: ['KeyW'] }],
		frame: 26,
		camera: 'pilot,5,~0,-10'
	}
} satisfies Record<string, Scenario>;
