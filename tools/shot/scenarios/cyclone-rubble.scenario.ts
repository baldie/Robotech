import { EARTH, type Scenario } from './common.ts';

export const order = 1589;

/** Off the road's end and round to the heap of rubble at (268, -50) (#3827): gunned from frame 5 to `cut`, right from `at` for `turn` frames. */
const ride = (
	about: string,
	[cut, at, turn]: readonly [number, number, number],
	frame: number,
	camera: string | null = 'pilot,7,~90,-6'
): Scenario => ({
	about,
	query: `${EARTH}&at=edge&scout=off&shotdrive=whole`,
	steps: [
		{ frame: 5, down: ['ShiftLeft'] },
		...(cut < at ? [{ frame: cut, up: ['ShiftLeft'] }] : []),
		{ frame: at, down: ['KeyD'] },
		{ frame: at + turn, up: ['KeyD'] },
		...(cut > at && cut < frame ? [{ frame: cut, up: ['ShiftLeft'] }] : [])
	].sort((a, b) => a.frame - b.frame),
	frame,
	...(camera ? { camera } : { hud: true })
});
const FAST = [999, 60, 42] as const;
const SLOW = [86, 120, 52] as const;

export default {
	'cyclone-rubble': ride('Flat out over a heap of rubble: off its crest (#3827)', FAST, 194),
	'cyclone-rubble-seat': ride('The same from its own camera (#3827)', FAST, 194, null),
	'cyclone-rubble-climb': ride('Slowly up a heap of rubble, its wheels on it (#3827)', SLOW, 335),
	'cyclone-rubble-slow': ride('Slowly over its top (#3827)', SLOW, 372)
} satisfies Record<string, Scenario>;
