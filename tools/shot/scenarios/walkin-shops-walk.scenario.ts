import { WALKIN_CITY, type Scenario } from './common.ts';

export const order = 970;

export default {
	'walkin-shops-walk': {
		about:
			"Walking in the walk-in shops row (#1381): across its first shop's floor, through where its party wall stood; the model's own inside walls are cut away at bake",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:shops_row:walk`,
		frameMs: 48,
		steps: [{ frame: 8, down: ['KeyW'] }],
		frame: 40,
		camera: 'pilot,2,~0,-5'
	}
} satisfies Record<string, Scenario>;
