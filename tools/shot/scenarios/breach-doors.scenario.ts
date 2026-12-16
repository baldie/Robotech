import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 150;

export default {
	'breach-doors': {
		about:
			"The fighter's arrival through the end wall's doors (#1398): it flies in out of the space diorama's depth, from inside the hold looking up at the doorway",
		query: `${SHOT_CITY}&at=arrival`,
		frame: 60,
		// City 5's doors: their centre on the -x end wall, from 170 m down the hold, a little below.
		camera: '-1200:402:-57,170,-90,8'
	}
} satisfies Record<string, Scenario>;
