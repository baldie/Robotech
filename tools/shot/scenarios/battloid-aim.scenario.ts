import type { Step } from '../../visual/capture.ts';
import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 448;

/**
 * The Battloid takes aim as it fires (#4077): both hands on the gun, the body
 * turned behind it, the barrel at the reticle; level, high, to either side,
 * strafing, walking, up off its knee and in the air, from the player's own eye, and
 * close from its left and in front. 0.1 s a frame.
 */
const STREET = `${SHOT_CITY}&at=guardianstreet&death=off`;
const GHOST = '&mpghosts=1&mpghostpark=on';
/** Stood up out of Guardian in the open lane, where no wall is near the eye. */
const STAND: Step[] = [
	{ frame: 2, down: ['KeyX'] },
	{ frame: 8, up: ['KeyX'] }
];
/** The mouse at (x, y) of the screen, then fire held from frame 32. */
const fire = (x: number, y: number, ...also: Step[]): Step[] => [
	...STAND,
	{ frame: 28, mouse: { x, y } },
	...also,
	{ frame: 32, down: ['KeyQ'] }
];

const shot = (
	about: string,
	steps: Step[],
	camera?: string,
	{ frame = 38, query = STREET } = {}
): Scenario => ({ about, query, frameMs: 100, steps, frame, ...(camera && { camera }) });

export default {
	'battloid-aim': shot(
		'The Battloid firing down the street, both hands on the gun (#4077)',
		fire(0.5, 0.45)
	),
	'battloid-aim-up': shot('The same, at something high above', fire(0.55, 0.2), undefined, {
		frame: 34
	}),
	'battloid-aim-left': shot('The same, far to its left', fire(0.12, 0.45), undefined, {
		frame: 34
	}),
	'battloid-aim-right': shot('The same, far to its right', fire(0.9, 0.45), undefined, {
		frame: 34
	}),
	'battloid-aim-walk': shot(
		'The same on the move: the upper body aims, the legs walk',
		fire(0.6, 0.4, { frame: 29, down: ['KeyW'] })
	),
	'battloid-aim-strafe': shot('The same, strafing', fire(0.6, 0.4, { frame: 29, down: ['KeyD'] })),
	'battloid-aim-crouch': shot(
		'The same, come up off its knee to fire',
		fire(0.5, 0.4, { frame: 29, down: ['KeyC'] })
	),
	'battloid-aim-air': shot(
		'The same, in the air',
		fire(0.5, 0.4, { frame: 31, down: ['Space'] }),
		undefined,
		{
			frame: 36
		}
	),
	'battloid-aim-front': shot(
		'Both hands on the gun, in its face',
		fire(0.5, 0.45),
		'craft,20,~150,4,1'
	),
	'battloid-aim-side': shot(
		'Both hands on the gun, from its left',
		fire(0.5, 0.45),
		'craft,20,~80,4,1'
	),
	'battloid-aim-up-side': shot('Aimed high, from its left', fire(0.55, 0.06), 'craft,22,~80,2,1', {
		frame: 44
	}),
	'battloid-aim-up-front': shot('Aimed high, in its face', fire(0.55, 0.06), 'craft,20,~150,0,1', {
		frame: 44
	}),
	'battloid-aim-off': shot(
		'As before (`?takeaim=off`): the gun arm level, the rest unmoved',
		fire(0.5, 0.45),
		undefined,
		{ query: `${STREET}&takeaim=off` }
	),
	'mp-battloid-aim': shot(
		"Another player's Battloid taking aim beside yours (#4077)",
		fire(0.6, 0.3),
		'craft,34,~185,4',
		{ query: `${STREET}${GHOST}` }
	)
} satisfies Record<string, Scenario>;
