import { WALKIN_CITY, type Scenario } from './common.ts';

export const order = 950;

export default {
	'walkin-hall-out': {
		about:
			"Inside the walk-in city hall's ground floor (#1381), looking out to the street through its door and glass",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:city_hall:ground`,
		frame: 24,
		camera: 'pilot,0,~180,-4'
	}
} satisfies Record<string, Scenario>;
