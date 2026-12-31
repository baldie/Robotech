import type { Step } from '../../visual/capture.ts';
import type { Scenario } from './common.ts';

export const order = 449;

/**
 * The Veritech carrying its weight (#4078): a Battloid setting off, stopping,
 * strafing each way and backing up, a Guardian boosting and braking, from the
 * player's own eye and close by. 0.1 s a frame; `-off` is `?weight=off`.
 */
/** City 7's boulevard is flat there: city 5's drops into a cut, and it would be off its feet. */
const STREET = `biome=city&cityseed=7&intro=0&at=guardianstreet&death=off`;
const GHOST = '&mpghosts=1&mpghostpark=on';
const STAND: Step[] = [
	{ frame: 2, down: ['KeyX'] },
	{ frame: 8, up: ['KeyX'] }
];
/** Stood up, then `key` held from frame 28. */
const go = (key: string, ...also: Step[]): Step[] => [
	...STAND,
	{ frame: 28, down: [key] },
	...also
];
const BOOST: Step[] = [{ frame: 20, down: ['ShiftLeft'] }];
const BRAKE: Step[] = [...BOOST, { frame: 28, up: ['ShiftLeft'] }];
/** From its left, and from behind it, close. */
const SIDE = 'craft,30,~90,3,-2';
const BACK = 'craft,30,~10,4,-2';

const shot = (
	about: string,
	steps: Step[],
	frame: number,
	camera?: string,
	query = STREET
): Scenario => ({ about, query, frameMs: 100, steps, frame, ...(camera && { camera }) });

/** One moment from the chase camera, from close by, and close by as it was before. */
const moment = (
	name: string,
	about: string,
	steps: Step[],
	frame: number,
	camera: string
): Record<string, Scenario> => ({
	[name]: shot(`${about} (#4078)`, steps, frame),
	[`${name}-close`]: shot(`${about}, close by`, steps, frame, camera),
	[`${name}-off`]: shot(
		`${about}, as before (\`?weight=off\`)`,
		steps,
		frame,
		camera,
		`${STREET}&weight=off`
	)
});

export default {
	...moment('battloid-set-off', 'A Battloid setting off down the street', go('KeyW'), 32, SIDE),
	...moment(
		'battloid-stop',
		'A Battloid stopping',
		go('KeyW', { frame: 42, up: ['KeyW'] }),
		46,
		SIDE
	),
	...moment('battloid-strafe-right', 'A Battloid strafing right', go('KeyD'), 35, BACK),
	...moment('battloid-strafe-left', 'A Battloid strafing left', go('KeyA'), 35, BACK),
	...moment('battloid-back-up', 'A Battloid backing up', go('KeyS'), 35, SIDE),
	...moment('guardian-speed-up', 'A Guardian boosting off along the street', BOOST, 26, SIDE),
	...moment('guardian-brake', 'A Guardian braking off boost', BRAKE, 32, SIDE),
	'mp-battloid-strafe': shot(
		"Another player's Battloid strafing beside yours (#4078)",
		go('KeyD'),
		35,
		'craft,34,~185,4',
		`${STREET}${GHOST}`
	)
} satisfies Record<string, Scenario>;
