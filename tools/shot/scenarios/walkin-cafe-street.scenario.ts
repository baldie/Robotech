import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 840;

export default {
	'walkin-cafe-street': {
		about:
			'The walk-in cafe pavilion from the pavement (#1381): its door at our 2.4 m rule, the lobby through its glass',
		query: `${SHOT_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:cafe_pavilion:street`,
		frame: 24,
		camera: 'pilot,4,~0,-2'
	}
} satisfies Record<string, Scenario>;
