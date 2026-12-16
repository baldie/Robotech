import { WALKIN_CITY, type Scenario } from './common.ts';

export const order = 910;

export default {
	'walkin-flats-out': {
		about:
			"Inside the walk-in flats's ground floor (#1381), looking out to the street through its door and glass",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:apartments:ground`,
		frame: 24,
		camera: 'pilot,0,~180,-4'
	}
} satisfies Record<string, Scenario>;
