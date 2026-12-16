import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 500;

export default {
	'hull-bulge': {
		about:
			"A fighter low beside a hull bulge (#1401), the chase seat swung toward its face: the game's own eye stays in front of it",
		query: `${SHOT_CITY}&at=hullbulge`,
		frame: 30
	}
} satisfies Record<string, Scenario>;
