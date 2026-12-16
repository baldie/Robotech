import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 490;

export default {
	'destroid-cut': {
		about: "The Destroid strike's cutscene at its fire shot (#1030), the game's own eye",
		query: `${SHOT_CITY}&at=chase&beaconpose=cut&beaconcut=fire`,
		frame: 30
	}
} satisfies Record<string, Scenario>;
