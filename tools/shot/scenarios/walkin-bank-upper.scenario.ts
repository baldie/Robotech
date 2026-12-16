import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 810;

export default {
	'walkin-bank-upper': {
		about:
			"Upstairs in the walk-in bank (#1381): the city's offices inside the model's walls, the pilot's eyes",
		query: `${SHOT_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:bank:upper`,
		frame: 24,
		camera: 'pilot,0,~0,-8'
	}
} satisfies Record<string, Scenario>;
