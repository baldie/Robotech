import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 300;

export default {
	'veritech-radar': {
		about:
			"On foot a block from the parked Veritech (#1507): the radar shows the machine the pilot got out of with the spare's airplane mark, the HUD in frame",
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:124.3:250`,
		frameMs: 48,
		frame: 40,
		hud: true
	}
} satisfies Record<string, Scenario>;
