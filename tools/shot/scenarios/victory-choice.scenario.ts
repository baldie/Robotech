import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 410;

export default {
	'victory-choice': {
		about:
			'The Victory choice (#1590): the boss down (`?wave=won`), the stamp, then Go for high score (Endless wave), Continue to next level or Fly again',
		query: `${SHOT_CITY}&at=chase&wave=won`,
		// 50 ms frames: the stamp lands at 1.6 s, the choice 0.9 s after (WAVES.victoryMs, promptMs).
		frameMs: 50,
		frame: 70,
		hud: true
	}
} satisfies Record<string, Scenario>;
