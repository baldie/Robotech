import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 470;

export default {
	'endless-wave': {
		about:
			'An endless wave (#1590, `?wave=endless`): the fourth wave breaking in, the counter "Wave 4" in the pips\' place',
		query: `${SHOT_CITY}&at=chase&wave=endless&death=off`,
		// 100 ms frames: the rumble ends 4 s in, and the raid's cutscene is over by about 20 s.
		frameMs: 100,
		frame: 240,
		hud: true
	}
} satisfies Record<string, Scenario>;
