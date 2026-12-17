import { WALKIN_CITY, type Scenario } from './common.ts';

export const order = 870;

export default {
	'walkin-shops-out': {
		about:
			"Inside the walk-in shops row's ground floor (#1381), looking out to the street through its door and glass",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:shops_row:ground`,
		frame: 24,
		camera: 'pilot,0,~180,-4'
	}
} satisfies Record<string, Scenario>;
