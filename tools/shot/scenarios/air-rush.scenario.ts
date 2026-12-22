import { type Scenario } from './common.ts';

export const order = 241;

/**
 * Air rushes out of raid holes (#2583, Options > Experimental): wave 2's
 * blast, 4 s of rumble in, through the cutscene's own camera, 100 ms a frame.
 * The hole opens about frame 46; `motion`, as reduced motion skips the streaks.
 */
const RAID = { frameMs: 100, frame: 51, motion: true } as const;
// City 3: no evacuation smoke stands between the camera and its first hole, as it does in city 5.
const QUERY = 'biome=city&cityseed=3&intro=0&at=chase&wave=2';

export default {
	'air-rush': {
		about:
			"Air rushing out of a raid's hole (#2583, `?airrush=on`): the cutscene's camera as the smoke, dust and paper go out through it",
		query: `${QUERY}&airrush=on`,
		...RAID
	},
	'air-rush-off': {
		about: "The same moment without it (#2583): today's, the smoke hanging at the hole",
		query: QUERY,
		...RAID
	}
} satisfies Record<string, Scenario>;
