import type { Step } from '../../visual/capture.ts';
import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 450;

/**
 * What happens to a Battloid shows in its body (#4079): a landing, sliding in
 * from a change at speed, a hard blow from each side and going down, from the
 * player's own eye and close by. `-off` is `?battloidmoves=off`.
 */
const FLAT = 'biome=city&cityseed=7&intro=0&at=guardianstreet&death=off';
const GHOST = '&mpghosts=1&mpghostpark=on';
/** From its left, its right, and from behind it, close. */
const LEFT = 'craft,30,~105,3,-2';
const RIGHT = 'craft,30,~-90,3,-2';
const BACK = 'craft,24,~10,4,-2';
/** 0.1 s a frame. */
const FRAME = 100;
const STAND: Step[] = [
	{ frame: 2, down: ['KeyX'] },
	{ frame: 8, up: ['KeyX'] }
];
const HOP: Step[] = [...STAND, { frame: 28, down: ['Space'] }, { frame: 30, up: ['Space'] }];
/** Turned to a building and up against it: what juts out over the street cuts the hop short. */
const UNDER = FLAT.replace('cityseed=7', 'cityseed=8');
const SHORT: Step[] = [
	...STAND,
	{ frame: 28, down: ['ArrowRight'] },
	{ frame: 35, up: ['ArrowRight'], down: ['KeyW'] },
	{ frame: 50, down: ['Space'] },
	{ frame: 52, up: ['Space'] },
	{ frame: 56, up: ['KeyW'] }
];
/** Boosting down the street as a Guardian, let go as it changes. */
const SLIDE: Step[] = [
	{ frame: 2, down: ['ShiftLeft'] },
	{ frame: 22, down: ['KeyX'], up: ['ShiftLeft'] },
	{ frame: 28, up: ['KeyX'] }
];
/** The same change from a stand. */
const SLOW: Step[] = [
	{ frame: 22, down: ['KeyX'] },
	{ frame: 28, up: ['KeyX'] }
];

const shot = (
	about: string,
	steps: Step[],
	frame: number,
	camera?: string,
	query = FLAT
): Scenario => ({ about, query, frameMs: FRAME, steps, frame, ...(camera && { camera }) });

/** One moment from the chase camera, from close by, and close by as it was before. */
const moment = (
	name: string,
	about: string,
	steps: Step[],
	frame: number,
	camera: string,
	query = FLAT
): Record<string, Scenario> => ({
	[name]: shot(`${about} (#4079)`, steps, frame, undefined, query),
	[`${name}-close`]: shot(`${about}, close by`, steps, frame, camera, query),
	[`${name}-off`]: shot(
		`${about}, as before (\`?battloidmoves=off\`)`,
		steps,
		frame,
		camera,
		`${query}&battloidmoves=off`
	)
});
const blow = (side: string, camera: string) =>
	moment(
		`battloid-hit-${side}`,
		`A Battloid hit hard from ${side === 'back' ? 'behind' : side === 'front' ? 'the front' : `its ${side}`}`,
		STAND,
		23,
		camera,
		`${FLAT}&shotblow=${side}`
	);

export default {
	...moment('battloid-land', 'A Battloid landing from a full hop', HOP, 43, LEFT),
	...moment('battloid-land-short', 'A Battloid landing from a short hop', SHORT, 61, LEFT, UNDER),
	...moment('battloid-slide', 'A Battloid sliding in from a change at speed', SLIDE, 35, LEFT),
	'battloid-slide-slow': shot('The same change from a stand: no slide', SLOW, 35, LEFT),
	...blow('front', LEFT),
	...blow('back', LEFT),
	...blow('left', BACK),
	...blow('right', BACK),
	...moment(
		'battloid-down',
		'A Battloid destroyed, down on one knee before the MIA screen',
		STAND,
		29,
		RIGHT,
		`${SHOT_CITY}&at=guardianstreet&waves=off&roam=off&shotblow=down`
	),
	'battloid-down-mia': {
		...shot(
			'The same under the MIA screen (#4079)',
			STAND,
			40,
			undefined,
			`${SHOT_CITY}&at=guardianstreet&waves=off&roam=off&shotblow=down`
		),
		hud: true
	},
	'mp-battloid-land': shot(
		"Another player's Battloid landing beside yours (#4079)",
		HOP,
		43,
		'craft,34,~185,4',
		`${FLAT}${GHOST}`
	)
} satisfies Record<string, Scenario>;
