import type { Step } from '../../visual/capture.ts';
import { EARTH, SHOT_CITY, type Scenario } from './common.ts';

export const order = 1592;

/**
 * The small poses on foot (#4080): the lean the way they go, the look before
 * the turn, and the brake, on both pilots. `-off` is the same moment without
 * them (`?footpose=off`).
 */
const CITY = `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:57:250`;
const TOWN = `${EARTH}&scout=off`;

const pose = (
	about: string,
	query: string,
	steps: Step[],
	frame: number,
	camera?: string
): Scenario => ({
	about: `${about} (#4080)`,
	query,
	steps: steps.filter((s) => s.frame < frame),
	frame,
	frameMs: 1000 / 30,
	...(camera ? { camera } : {})
});
/** From straight behind the body, and from its left side. */
const BACK = 'pilot,3.4,~0,-6,1';
const SIDE = 'pilot,3.4,~90,-4,1';
const FRONT = 'pilot,3,~180,-6,1.1';

const hold = (...keys: string[]): Step[] => [{ frame: 4, down: keys }];
/** The arrow turns the look 3 rad/s. */
const turn = (key: string, frames: number): Step[] => [
	{ frame: 4, down: [key] },
	{ frame: 4 + frames, up: [key] }
];
const sprint: Step[] = [
	{ frame: 4, down: ['KeyW', 'ShiftLeft'] },
	{ frame: 26, up: ['KeyW', 'ShiftLeft'] }
];

const both = (word: string, query: string, who: string): Record<string, Scenario> => ({
	[`${word}-lean-left`]: pose(`${who} strafing left`, query, hold('KeyA'), 24, BACK),
	[`${word}-lean-right`]: pose(`${who} strafing right`, query, hold('KeyD'), 24, BACK),
	[`${word}-lean-back`]: pose(`${who} backing up`, query, hold('KeyS'), 24, SIDE),
	[`${word}-lean-corner`]: pose(
		`${who} running round a corner to the left`,
		query,
		hold('KeyW', 'ArrowLeft'),
		24,
		BACK
	),
	[`${word}-look`]: pose(
		`${who} standing, a small look right: the head and shoulders`,
		query,
		turn('ArrowRight', 8),
		18,
		FRONT
	),
	[`${word}-look-round`]: pose(
		`${who} standing, a big look right: part way round, stepping`,
		query,
		turn('ArrowRight', 23),
		18,
		FRONT
	),
	[`${word}-brake`]: pose(`${who} braking from a sprint`, query, sprint, 32, SIDE),
	[`${word}-brake-end`]: pose(`${who} settled after the brake`, query, sprint, 46, SIDE)
});

export default {
	...both('foot', CITY, 'The pilot'),
	...both('rider', TOWN, 'The Earth rider'),
	'foot-lean-left-off': pose(
		'As foot-lean-left, off',
		`${CITY}&footpose=off`,
		hold('KeyA'),
		24,
		BACK
	),
	'foot-brake-off': pose('As foot-brake, off', `${CITY}&footpose=off`, sprint, 32, SIDE),
	'foot-lean-chase': pose('Strafing left as the player sees it', CITY, hold('KeyA'), 24),
	'foot-look-chase': pose(
		'A small look right as the player sees it',
		CITY,
		turn('ArrowRight', 8),
		18
	),
	'foot-brake-chase': pose('The brake as the player sees it', CITY, sprint, 32),
	'foot-look-other': pose(
		'Another player beside you, looking right as you do',
		`${CITY}&mpghosts=1&mpghostpark=on`,
		// Once their model is in.
		turn('ArrowRight', 8).map((s) => ({ ...s, frame: s.frame + 20 })),
		38,
		'-725.2:1:73,3.6,70,-6'
	)
} satisfies Record<string, Scenario>;
