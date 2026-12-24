import type { Step } from '../../visual/capture.ts';
import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 905;

/**
 * Another player's spent brass (`?mpghosts=2&mpghostpark=on`, debug): the
 * second scripted seat stands on the open street 17 m to the left of yours (the
 * first is in the hull wall) and fires as yours does, so each of you should
 * have a pile of casings on the street (#3007).
 */
const STREET = `${SHOT_CITY}&at=backtohull&death=off&mpghosts=2&mpghostpark=on`;
/** A burst, then time for the last of it to land and lie. */
const BURST: Step[] = [
	{ frame: 5, down: ['KeyQ'] },
	{ frame: 25, up: ['KeyQ'] }
];

export default {
	'mp-brass': {
		about: "Another player's Battloid after a burst, its brass on the street beside yours (#3007)",
		query: STREET,
		frameMs: 100,
		steps: BURST,
		frame: 65,
		camera: 'craft,34,~150,-32'
	}
} satisfies Record<string, Scenario>;
