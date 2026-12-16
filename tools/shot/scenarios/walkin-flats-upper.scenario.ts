import { WALKIN_CITY, type Scenario } from './common.ts';

export const order = 920;

export default {
	'walkin-flats-upper': {
		about:
			"The walk-in flats's top floor (#1381): the city's rooms inside the model's walls, out through its windows",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:apartments:upper`,
		frame: 24,
		camera: 'pilot,0,~0,-6'
	}
} satisfies Record<string, Scenario>;
