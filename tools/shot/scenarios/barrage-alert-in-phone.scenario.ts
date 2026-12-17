import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 298;

export default {
	'barrage-alert-in-phone': {
		about: "The barrage's alert indoors in the zone on a phone (#1727): red, an arrow out",
		query: `${SHOT_CITY}&at=chase&beaconpose=walk&death=off&shotpilot=-840:0:-117:0`,
		frameMs: 48,
		frame: 30,
		hud: true,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
