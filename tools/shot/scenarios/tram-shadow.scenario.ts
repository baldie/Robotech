import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1095;

export default {
	'tram-shadow': {
		about:
			'An elevated tram between stations (#1856): tram 0 of city 5 mid-run near x 150 about 28 s in, seen from high over the street, its shadow cast south of the beam onto the far pavement',
		// The pilot on foot under the line, so the tight cascade's square holds the train.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=150:0:-525:0`,
		frameMs: 250,
		frame: 112,
		camera: '150:0:-548,90,0,-80'
	}
} satisfies Record<string, Scenario>;
