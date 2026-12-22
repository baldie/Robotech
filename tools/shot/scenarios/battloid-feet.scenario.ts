import type { Step } from '../../visual/capture.ts';
import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 445;

/**
 * Battloid's feet on the street (#2573), from ground level, front and side:
 * stood up out of Guardian, stood still after a walk, and parked with the
 * pilot climbed out. 0.2 s a frame.
 */
const STOOD = `${SHOT_CITY}&at=backtohull&death=off`;
/** The transform held in Guardian (stood in the lane): up into Battloid. */
const TRANSFORM: Step[] = [
	{ frame: 2, down: ['KeyX'] },
	{ frame: 5, up: ['KeyX'] }
];
const WALK: Step[] = [
	{ frame: 1, down: ['KeyW'] },
	{ frame: 4, up: ['KeyW'] }
];
const OUT: Step[] = [
	{ frame: 2, down: ['KeyF'] },
	{ frame: 3, up: ['KeyF'] }
];
/** The eye half a metre over the street, 20 m off, level: in its face, and from its side. */
const FRONT = 'craft,20,~180,0,-10.6';
const SIDE = 'craft,20,~-90,0,-10.6';
/** Parked it has the hull wall close on that side: from the other. */
const FAR_SIDE = 'craft,20,~90,0,-10.6';

const shot = (
	about: string,
	camera: string,
	rest: Omit<Scenario, 'about' | 'camera'>
): Scenario => ({
	about,
	frameMs: 200,
	camera,
	...rest
});
const FROM_GUARDIAN = {
	query: `${SHOT_CITY}&at=guardianstreet&death=off`,
	steps: TRANSFORM,
	frame: 16
};
/** Its walk coasts and its legs settle for 4 s after the stick is let go. */
const WALKED = { query: STOOD, steps: WALK, frame: 26 };
const PARKED = { query: STOOD, steps: OUT, frame: 12 };

export default {
	'battloid-feet-front': shot(
		"Battloid's feet from ground level, in front, just stood up out of Guardian (#2573)",
		FRONT,
		FROM_GUARDIAN
	),
	'battloid-feet-side': shot('The same feet from its side (#2573)', SIDE, FROM_GUARDIAN),
	'battloid-feet-walked-front': shot(
		"Battloid's feet from in front, stood still after a walk (#2573)",
		FRONT,
		WALKED
	),
	'battloid-feet-walked-side': shot('The same feet from its side (#2573)', SIDE, WALKED),
	'battloid-feet-out-front': shot(
		"The parked Battloid's feet from in front, the pilot climbed out (#2573)",
		FRONT,
		PARKED
	),
	'battloid-feet-out-side': shot('The same feet from its side (#2573)', FAR_SIDE, PARKED)
} satisfies Record<string, Scenario>;
