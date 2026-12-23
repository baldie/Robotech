import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 242;

export default {
	'breach-seal': {
		about:
			"A raid's hole from the blast to sealed (#2776): the smoke dragged out, the thin wisps after it, and the shutter's two leaves locking on their tooth",
		query: `${SHOT_CITY}&at=chase&wave=2`,
		// raid-blast's hole, from 85 m off: open about frame 45, the leaves close over frames 87 to 93, sealed after.
		frameMs: 100,
		frame: 91,
		camera: '-748:406:700,85,20,6'
	}
} satisfies Record<string, Scenario>;
