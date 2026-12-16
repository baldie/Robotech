import { WALKIN_CITY, type Scenario } from './common.ts';

export const order = 990;

export default {
	'walkin-flats-walk': {
		about:
			"Walking in the walk-in flats (#1381): along its top floor behind the corridor, through where its cross wall stood; the model's own inside walls are cut away at bake",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:apartments:walk`,
		frameMs: 48,
		steps: [{ frame: 8, down: ['KeyW'] }],
		frame: 40,
		camera: 'pilot,2,~0,-5'
	}
} satisfies Record<string, Scenario>;
