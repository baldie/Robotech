import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 480;

export default {
	'car-lost': {
		about:
			'The pilot lost with the car (#1404): the car blows with the pilot in it, its 5 s fuse after it was emptied (#1853), MIA on that step, the HUD gone under the stamp',
		query: `${SHOT_CITY}&at=chase&shotdrive=dying`,
		// 100 ms frames: the car is emptied on the first step and blows 5 s on (frame 50); the stamp has landed (MIA_TIMELINE) by about 1.5 s after.
		frameMs: 100,
		frame: 66,
		camera: 'pilot,10,~140,-25'
	}
} satisfies Record<string, Scenario>;
