import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 830;

export default {
	'walkin-cafe-back': {
		about:
			"The walk-in cafe pavilion's side door (#1706): opened as its back door, so it is no dead end, the pilot's eyes 3 m out",
		query: `${SHOT_CITY}&at=chase&shotpilot=walkin:cafe_pavilion:back`,
		frame: 24,
		camera: 'pilot,0,~0,-5'
	}
} satisfies Record<string, Scenario>;
