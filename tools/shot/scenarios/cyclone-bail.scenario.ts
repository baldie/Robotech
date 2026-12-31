import { EARTH, type Scenario } from './common.ts';

export const order = 1591;

/**
 * Jumping off at speed (#3816): on the Cyclone, floored down the street from frame 3 and
 * Get off pressed at 18, four steps of the run a frame. Its rider slides after it (#4042).
 * With `scouts`, two are coming: the bike comes to a stop among them at about frame 84.
 */
const bail = (
	about: string,
	frame: number,
	camera: string | null,
	{ issue = 4042, scouts = false } = {}
): Scenario => ({
	about: `${about} (#${issue})`,
	query: `${EARTH}&saddlegun=off${scouts ? '&shotbunch=2' : '&scout=off&shotdrive=whole'}`,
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
/** From ahead of them and to their left: the hand on the ground, and the gun. */
const FRONT = 'pilot,4,~140,-12,-0.2';

export default {
	'cyclone-bail': bail(
		'Jump off at speed: just off it, sliding, the Cyclone rolling on',
		20,
		BEHIND
	),
	'cyclone-bail-seat': bail(
		'Jump off at speed: at speed in the saddle, Get off is offered',
		17,
		null,
		{ issue: 3816 }
	),
	'cyclone-bail-slide': bail('The slide, half way: a hand on the ground, the gun up', 24, FRONT),
	'cyclone-bail-slide-hud': bail('The slide as its player sees it', 24, null),
	'cyclone-bail-slide-end': bail('The slide, about to stop', 28, FRONT),
	'cyclone-bail-stood': bail('The slide over, on their feet', 36, FRONT),
	'cyclone-bail-chase': bail(
		'Jump off at speed: the Invid on the empty Cyclone down the street, its rider left alone',
		80,
		'4:1:0,24,262,-14',
		{ issue: 3816, scouts: true }
	)
} satisfies Record<string, Scenario>;
