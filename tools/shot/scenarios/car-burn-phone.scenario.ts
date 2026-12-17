import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 482;

/**
 * A driven car emptied under the pilot (#1853): it burns for CAR_FUSE's 5 s,
 * then blows. 100 ms frames: the pilot gets out on the Use (F) 2 s in, the
 * blast at frame 50; `--frames 6 --every 9` is the strip, burning to the blast.
 */
export default {
	'car-burn-phone': {
		about:
			'A driven car emptied under the pilot (#1853) on a phone: on fire, the pilot gets out 2 s in, then the blast 5 s after the hit',
		query: `${SHOT_CITY}&at=chase&shotdrive=dying`,
		frameMs: 100,
		steps: [{ frame: 20, press: ['KeyF'] }],
		frame: 54,
		camera: 'pilot,12,~140,-25',
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
