import { WALKIN_CITY, type Scenario } from './common.ts';

export const order = 980;

export default {
	'walkin-hall-walk': {
		about:
			"Walking in the walk-in city hall (#1381): across its ground floor, through where its stair core stood; the model's own inside walls are cut away at bake",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:city_hall:walk`,
		frameMs: 48,
		steps: [{ frame: 8, down: ['KeyW'] }],
		frame: 40,
		camera: 'pilot,2,~0,-5'
	}
} satisfies Record<string, Scenario>;
