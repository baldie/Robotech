import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 471;

export default {
	'rau-wave': {
		about:
			'The green Queadluun-Rau in a wave (#1834, `?wave=3`): wave 3 breaks in, Miriya, a Glaug and the green Rau, the eye on the Rau (foe 2)',
		query: `${SHOT_CITY}&at=chase&wave=3&death=off&shotcam=foe:2,45,~150,8`,
		// 100 ms frames: the rumble ends 4 s in, and the raid's cutscene is over by about 20 s.
		frameMs: 100,
		frame: 240,
		hud: true
	}
} satisfies Record<string, Scenario>;
