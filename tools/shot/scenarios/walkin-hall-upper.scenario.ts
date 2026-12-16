import { WALKIN_CITY, type Scenario } from './common.ts';

export const order = 960;

export default {
	'walkin-hall-upper': {
		about:
			"The walk-in city hall's top floor (#1381): the city's rooms inside the model's walls, out through its windows",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:city_hall:upper`,
		frame: 24,
		camera: 'pilot,0,~0,-6'
	}
} satisfies Record<string, Scenario>;
