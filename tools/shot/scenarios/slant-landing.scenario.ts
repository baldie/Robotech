import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 225;

export default {
	'slant-landing': {
		about:
			'A Guardian let go over a slanted roof (#3079), stood on the slant where it came down; it was once thrown off to the street',
		query: `${SHOT_CITY}&at=slantroof&death=off`,
		frameMs: 48,
		frame: 60,
		camera: 'craft,50,~150,-25'
	}
} satisfies Record<string, Scenario>;
