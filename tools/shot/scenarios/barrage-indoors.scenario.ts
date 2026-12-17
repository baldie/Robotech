import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 290;

export default {
	'barrage-indoors': {
		about:
			"The barrage's alert indoors in the zone (#1618, #1727): the beacon planted, the pilot inside a building in the red ring, who cannot see it; the HUD's alert red, an arrow out",
		query: `${SHOT_CITY}&at=chase&beaconpose=walk&death=off&shotpilot=-840:0:-117:0`,
		frameMs: 48,
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
