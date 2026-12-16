import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 160;

export default {
	'breach-raid': {
		about:
			"A raid's hole already blasted (#1398, `?shotholes=1`): the space diorama behind it, seen at a slant from inside the hold, its shutter just starting down",
		query: `${SHOT_CITY}&at=chase&shotholes=1`,
		frame: 3,
		// City 5's first raid hole, on the +z wall, from 120 m off at 40 degrees.
		camera: '-748:406:700,120,40,4'
	}
} satisfies Record<string, Scenario>;
