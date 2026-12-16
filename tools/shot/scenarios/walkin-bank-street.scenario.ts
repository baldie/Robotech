import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 800;

export default {
	'walkin-bank-street': {
		about:
			'The walk-in bank from across the pavement (#1381, Options > Experimental > Pre-built doors): its street door, and rooms seen through its glass',
		query: `${SHOT_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:bank:street`,
		frame: 24,
		camera: 'pilot,4,~0,-2'
	}
} satisfies Record<string, Scenario>;
