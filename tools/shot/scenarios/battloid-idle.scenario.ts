import type { Step } from '../../visual/capture.ts';
import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 447;

/**
 * The Battloid stood at ease (#2885): the gun pod held near the body, angled
 * up, and the left fist by the hip; from in front, from both sides and from
 * the player's own eye. Then firing out of it, and back at ease after. 0.2 s
 * a frame, so the arms have time to settle.
 */
const STREET = `${SHOT_CITY}&at=guardianstreet&death=off`;
/** Stood up out of Guardian in the open lane, where no wall is near the eye. */
const STAND: Step[] = [
	{ frame: 2, down: ['KeyX'] },
	{ frame: 5, up: ['KeyX'] }
];
const FIRE: Step[] = [...STAND, { frame: 20, down: ['KeyQ'] }];
const FIRED: Step[] = [...FIRE, { frame: 23, up: ['KeyQ'] }];
/** On its chest, 1 m over the pivot. */
const eye = (yaw: number) => `craft,22,~${yaw},0,1`;

const shot = (about: string, camera: string | undefined, steps = STAND, frame = 20): Scenario => ({
	about,
	query: STREET,
	frameMs: 200,
	steps,
	frame,
	...(camera && { camera })
});

export default {
	'battloid-idle-front': shot('The Battloid stood at ease (#2885), in its face', eye(180)),
	'battloid-idle-gun-side': shot('The same stance from its right, the gun side', eye(-90)),
	'battloid-idle-left-side': shot('The same stance from its left, the free arm', eye(90)),
	'battloid-idle-eye': shot('The same stance from the player’s own eye', undefined),
	'battloid-idle-firing': shot(
		'Firing out of that stance (#2885): the gun level down the street',
		eye(-90),
		FIRE,
		22
	),
	'battloid-idle-fired': shot('At ease again after firing (#2885)', eye(-90), FIRED, 32)
} satisfies Record<string, Scenario>;
