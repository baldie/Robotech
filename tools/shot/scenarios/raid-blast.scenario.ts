import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 240;

export default {
	'raid-blast': {
		about:
			"A raid's blast (#834, #1476): wave 2 (`?wave=2`) rumbles 4 s, then tears a new hole high in a wall; a strip shows the wall whole, the explosion, then the hole open under it",
		query: `${SHOT_CITY}&at=chase&wave=2`,
		// 50 ms frames: the rumble ends 4 s in, about frame 80; the hole opens about 0.4 s after (RAID.openMs).
		frameMs: 50,
		frame: 96,
		// The same hole as breach-raid's (city 5's first raid hole, on the +z wall), from 160 m off at 40 degrees.
		camera: '-748:406:700,160,40,4'
	}
} satisfies Record<string, Scenario>;
