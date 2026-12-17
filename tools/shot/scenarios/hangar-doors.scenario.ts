import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 740;

export default {
	'hangar-doors': {
		about:
			"The U.N. Spacy hangar's lift door sliding open under a Guardian (#1479, `?unhangar=on`): the deck and the shaft's walls show in the opening, not the street",
		query: `${SHOT_CITY}&unhangar=on&at=hangar`,
		frame: 40,
		frameMs: 48,
		// City 5's lift: its middle on the street, seen from over the street side, looking down.
		camera: '-966.2:0:-137.2,30,200,-55'
	}
} satisfies Record<string, Scenario>;
