import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 482;

/**
 * City 5's one car on fire as the city loads (#2486): wrecked and burning on
 * its fuse from the first frame, the pilot at its door and no way in.
 */
export default {
	'car-on-fire': {
		about:
			'A car on fire as the city loads (#2486), the pilot beside it: wrecked and burning, no prompt to get in',
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=138.9:0:276.3:20`,
		frameMs: 48,
		frame: 24,
		hud: true,
		camera: 'pilot,9,~150,-22'
	}
} satisfies Record<string, Scenario>;
