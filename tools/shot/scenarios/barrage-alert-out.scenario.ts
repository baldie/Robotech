import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 292;

export default {
	'barrage-alert-out': {
		about:
			"The barrage's alert out of the zone (#1727): the beacon planted, the pilot on the street past the red ring; every pilot sees the countdown, in amber",
		query: `${SHOT_CITY}&at=chase&beaconpose=walk&death=off&shotpilot=-719.4:0:124.3:250`,
		frameMs: 48,
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
