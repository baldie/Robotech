import type { Step } from '../../visual/capture.ts';
import { EARTH, type Scenario } from './common.ts';

export const order = 1596.3;

/** A mine picked up by the start, then over to the Cyclone, on it, and away down the street. */
const RIDES: Step[] = [
	{ frame: 4, down: ['KeyF'] },
	{ frame: 6, up: ['KeyF'] },
	{ frame: 8, down: ['KeyD', 'KeyW'] },
	{ frame: 20, up: ['KeyD', 'KeyW'] },
	{ frame: 24, down: ['KeyF'] },
	{ frame: 26, up: ['KeyF'] },
	{ frame: 30, down: ['ShiftLeft'] }
];
/** Get off held, and the mine on the road behind. */
const DROPS: Step[] = [
	{ frame: 60, down: ['KeyF'] },
	{ frame: 70, up: ['KeyF'] }
];
const drop = (about: string, frame: number, camera?: string): Scenario => ({
	about: `${about} (#4017)`,
	query: `${EARTH}&scout=off&shotmines=on&saddlegun=off&ridemine=on&shotpilot=-293.6:0:1.2:90`,
	frameMs: 50,
	steps: [...RIDES, ...DROPS].filter((s) => s.frame < frame),
	frame,
	...(camera ? { camera } : { hud: true })
});

export default {
	'cyclone-mine-hold': drop('Get off held in the saddle with a mine in hand: its ring fills', 65),
	'cyclone-mine-drop': drop('The mine just off the back of the Cyclone', 69, 'pilot,6,~150,-14')
} satisfies Record<string, Scenario>;
