import { EARTH, type Scenario } from './common.ts';

export const order = 1518;

/** A broken shop of the ruins ring, building 33, its two free walls in view. */
const SHOP = `${EARTH}&scout=off&shotpilot=41:0:125:180`;
const camera = '39:2.5:101.5,20,130,-8';

/** The vines on a standing ruin (#3407), and the shop gone, and them with it. */
export default {
	'earth-vines': {
		about: 'Vines down the walls of a broken shop in the Earth town (#3407)',
		query: SHOP,
		frame: 30,
		camera
	},
	'earth-vines-rubble': {
		about: 'The same shop as rubble, no vine left over it (#3407)',
		query: `${SHOP}&shotruin=33:rubble`,
		// 250 ms frames, as `ruin-rubble`: 9 s on, settled.
		frameMs: 250,
		frame: 36,
		camera
	}
} satisfies Record<string, Scenario>;
