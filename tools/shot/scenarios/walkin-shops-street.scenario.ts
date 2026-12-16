import { WALKIN_CITY, type Scenario } from './common.ts';

export const order = 850;

export default {
	'walkin-shops-street': {
		about:
			'The walk-in shops row from across the pavement (#1381, Options > Experimental > Pre-built doors): its street door cut to our 2.4 m rule, rooms seen through its glass',
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:shops_row:street`,
		frame: 24,
		camera: 'pilot,4,~0,-2'
	}
} satisfies Record<string, Scenario>;
