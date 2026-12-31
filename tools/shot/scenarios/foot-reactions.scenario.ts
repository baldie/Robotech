import type { Step } from '../../visual/capture.ts';
import { EARTH, SHOT_CITY, type Scenario } from './common.ts';

export const order = 1594;

/**
 * What the body does for what happens to somebody on foot (#4082): the guard
 * through broken glass, the crouch off a big drop, the flinch at a blast and
 * the stagger from a claw. `-off` is the same moment without (`?reactions=off`).
 */
const pose = (
	about: string,
	query: string,
	steps: Step[],
	frame: number,
	camera?: string,
	frameMs = 1000 / 30
): Scenario => ({
	about: `${about} (#4082)`,
	query,
	steps: steps.filter((s) => s.frame < frame),
	frame,
	frameMs,
	...(camera ? { camera } : {})
});
const SIDE = 'pilot,3.2,~90,-4,1';
const FRONT = 'pilot,3,~160,-4,1.1';
const OFF = '&reactions=off';

/** Building 3 hurt until its glass goes, the pilot in the street before one of its shopfronts. */
const SHOP = `${SHOT_CITY}&at=chase&shotpilot=-1092.8:0:-533.36:0&shotruin=3:wounded`;
const through: Step[] = [
	{ frame: 48, down: ['KeyW'] },
	{ frame: 58, press: ['Space'] }
];
/** A broken window of a home in the Earth town, with no glass from the start, run and jumped at. */
const HOUSE = `${EARTH}&scout=off&shotpilot=-153.97:0:14.86:0`;
const intoHome: Step[] = [
	{ frame: 24, down: ['KeyW', 'ShiftLeft'] },
	{ frame: 29, press: ['Space'] }
];
const INTO = 'pilot,2.6,~60,-4,1';

/** Let fall from so high (m) over the street. */
const drop = (h: number) => `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:${h}:57:250`;
const DOWN = 30;
const riderDrop = `${EARTH}&scout=off&shotpilot=-20:4.4:0:90`;

/** Beside City 5's car on fire as it loads, which blows 12 s in. */
const CAR = `${SHOT_CITY}&at=chase&death=off&shotpilot=133:0:281:120`;
const BLOWN = 62;
/** An Invid's claw from so far round to the rider's right. The eye is by the Invid, looking away from it. */
const clawed = (deg: number, more = '') => `${EARTH}&shotbunch=claw:${deg}${more}`;
const HIT = 21;
/** From in front. The Invid beside them can be at the edge of it: crop that off before a picture is posted. */
const FACE = 'pilot,2,~175,-4,1';

export default {
	'react-glass': pose('Through a broken shop window', SHOP, through, 71, INTO),
	'react-glass-chase': pose('...as the player sees it', SHOP, through, 71),
	'react-glass-off': pose('As react-glass-chase, off', SHOP + OFF, through, 71),
	'react-glass-rider': pose('The rider through the window of a home', HOUSE, intoHome, 34, INTO),
	'react-land': pose('Down off a storey', drop(4.4), [], DOWN, SIDE),
	'react-land-front': pose('...from the front', drop(4.4), [], DOWN, FRONT),
	'react-land-chase': pose('...as the player sees it', drop(4.4), [], DOWN),
	'react-land-off': pose('As react-land, off', drop(4.4) + OFF, [], DOWN, SIDE),
	'react-land-rider': pose('The rider down off a storey', riderDrop, [], DOWN),
	'react-land-jump': pose(
		'Down off an ordinary jump, as ever',
		drop(0),
		[{ frame: 4, press: ['Space'] }],
		27,
		SIDE
	),
	'react-flinch': pose('A car blows up beside them, stood', CAR, [], BLOWN, FRONT, 200),
	'react-flinch-chase': pose('...as the player sees it', CAR, [], BLOWN, undefined, 200),
	'react-flinch-run': pose(
		'...and running, they run on',
		CAR,
		[{ frame: BLOWN - 3, down: ['KeyW'] }],
		BLOWN,
		SIDE,
		200
	),
	'react-claw-front': pose('Clawed from in front', clawed(0), [], HIT, 'pilot,2.6,~150,-4,1'),
	'react-claw-left': pose('Clawed from the left', clawed(-90), [], HIT, FACE),
	'react-claw-off': pose('As -left, off', clawed(-90, OFF), [], HIT, FACE)
} satisfies Record<string, Scenario>;
