import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 290;

export default {
	'barrage-indoors': {
		about:
			"The barrage's indoor alert (#1618): the beacon planted, the pilot inside a building in the red ring, who cannot see it; the HUD says get out and points the way",
		query: `${SHOT_CITY}&at=chase&beaconpose=walk&barragewarn=alarm&death=off&shotpilot=-840:0:-117:0`,
		frameMs: 48,
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
