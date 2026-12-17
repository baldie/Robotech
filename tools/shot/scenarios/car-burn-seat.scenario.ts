import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 483;

/** A driven car emptied under the pilot (#1853), the pilot staying at the wheel: 100 ms frames, the blast at frame 50. */
export default {
	'car-burn-seat': {
		about:
			'A driven car emptied under the pilot (#1853): the pilot stays at the wheel; it burns 5 s, blows, and they are lost with it (#1404)',
		query: `${SHOT_CITY}&at=chase&shotdrive=dying`,
		frameMs: 100,
		frame: 54,
		camera: 'pilot,12,~140,-25'
	}
} satisfies Record<string, Scenario>;
