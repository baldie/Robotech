import { EARTH, type Scenario } from './common.ts';

export const order = 1591;

/**
 * Jumping off at speed (#3816, Experimental): on the Cyclone, two Scouts coming, floored down
 * the street at them from frame 3 and Get off pressed at 18, four steps of the run a frame.
 * The bike comes to a stop among them at about frame 84, its rider 44 m back.
 */
const bail = (about: string, frame: number, on: boolean, camera: string | null): Scenario => ({
	about: `${about} (#3816)`,
	query: `${EARTH}&saddlegun=off&shotbunch=2${on ? '&bail=on' : ''}`,
	steps: [
		{ frame: 3, down: ['ShiftLeft'] },
		{ frame: 18, press: ['KeyF'] },
		{ frame: 19, up: ['ShiftLeft'] }
	].filter((s) => s.frame < frame),
	frame,
	frameMs: 1000 / 15,
	...(camera ? { camera } : { hud: true })
});

/** From behind the rider, looking down the street after the bike. */
const BEHIND = 'pilot,5,~-15,-10';

export default {
	'cyclone-bail': bail(
		'Jump off at speed on: just off it, the Cyclone rolling on by itself at the Invid',
		22,
		true,
		BEHIND
	),
	'cyclone-bail-seat': bail(
		'Jump off at speed on: at speed in the saddle, Get off is offered',
		17,
		true,
		null
	),
	'cyclone-bail-chase': bail(
		'Jump off at speed on: the Invid on the empty Cyclone down the street, its rider left alone',
		80,
		true,
		'-8:1:0,16,~-35,-14'
	),
	'cyclone-bail-off': bail(
		'Jump off at speed off: the same press does nothing, still riding',
		22,
		false,
		BEHIND
	),
	'cyclone-bail-seat-off': bail(
		'Jump off at speed off: at speed in the saddle, no Get off',
		17,
		false,
		null
	)
} satisfies Record<string, Scenario>;
