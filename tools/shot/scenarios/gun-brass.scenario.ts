import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 443;

/**
 * The GU-11's spent brass (#2310, `?gunbrass=on`): Battloid on the street
 * holds the trigger, the casings arc out of the pod's side to the street, and
 * past the cap the oldest shrink away. Seen from its right, the side they go.
 */
const BRASS = `${SHOT_CITY}&at=backtohull&death=off&gunbrass=on`;
const FIRE = [{ frame: 10, down: ['KeyQ'] }];

export default {
	'gun-brass': {
		about:
			'GU-11 brass (#2310): Battloid firing on the street, casings arcing out of the pod to the ground, seen from its right',
		query: BRASS,
		steps: FIRE,
		frame: 70,
		camera: 'craft,20,~100,-8'
	},
	'gun-brass-pile': {
		about:
			'GU-11 brass past the cap (#2310): six seconds of fire, the oldest casings on the street shrinking away as new ones land',
		query: BRASS,
		steps: FIRE,
		frame: 370,
		camera: 'craft,16,~120,-30'
	}
} satisfies Record<string, Scenario>;
