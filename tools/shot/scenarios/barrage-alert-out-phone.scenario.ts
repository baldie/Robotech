import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 296;

export default {
	'barrage-alert-out-phone': {
		about: "The barrage's alert out of the zone on a phone (#1727): amber, the countdown only",
		query: `${SHOT_CITY}&at=chase&beaconpose=walk&death=off&shotpilot=-719.4:0:124.3:250`,
		frameMs: 48,
		frame: 30,
		hud: true,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
