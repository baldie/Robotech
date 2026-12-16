import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 294;

export default {
	'barrage-alert-in': {
		about:
			"The barrage's alert outdoors in the zone (#1727): the beacon planted, the pilot on the street inside the red ring; the alert red, an arrow out",
		query: `${SHOT_CITY}&at=chase&beaconpose=walk&death=off&shotpilot=-924:0:-114:0`,
		frameMs: 48,
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
