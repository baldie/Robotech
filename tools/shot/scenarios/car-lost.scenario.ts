import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 480;

export default {
	'car-lost': {
		about:
			'The pilot lost with the car (#1404): the car destroyed with the pilot in it, MIA on that step, the HUD gone under the stamp',
		query: `${SHOT_CITY}&at=chase&shotdrive=dying`,
		// 48 ms frames: the car dies on the first step; the stamp has landed (MIA_TIMELINE) by about 1.5 s.
		frameMs: 48,
		frame: 45,
		camera: 'pilot,10,~140,-25'
	}
} satisfies Record<string, Scenario>;
