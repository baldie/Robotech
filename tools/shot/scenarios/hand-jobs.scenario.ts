import { openingBike, openingCell } from '../../../src/core/earth/opening.ts';
import type { Step } from '../../visual/capture.ts';
import { EARTH, SHOT_CITY, type Scenario } from './common.ts';

export const order = 1594.5;

/**
 * What the hands do for the jobs on foot (#4083): a canister thrown underhand, one
 * poured into the Cyclone, scrap pulled free, a mine set down and the beacon planted.
 * Without a camera it is as the player sees it. `-off` is the same moment without
 * (`?handjobs=off`). 30 frames a second, the pour 20.
 */
const pose = (
	about: string,
	query: string,
	steps: Step[],
	frame: number,
	camera?: string,
	frameMs = 1000 / 30
): Scenario => ({
	about: `${about} (#4083)`,
	query,
	steps: steps.filter((s) => s.frame < frame),
	frame,
	frameMs,
	...(camera ? { camera } : {})
});
const SIDE = 'pilot,2.6,~-90,-4,1';
const FRONT = 'pilot,2.6,~-150,-4,1';
const OFF = '&handjobs=off';
const TOWN = `${EARTH}&scout=off`;

/** A canister bought at a truck, its back down, then thrown clear of it and the Cyclone: the Use goes down at `F`. */
const THROW = `${TOWN}&shottruck=0`;
const F = 112;
const thrown: Step[] = [
	{ frame: 74, down: ['Digit5'] },
	{ frame: 75, up: ['Digit5'] },
	{ frame: 80, down: ['KeyS', 'KeyA'] },
	{ frame: 106, up: ['KeyS', 'KeyA'] },
	{ frame: F, down: ['KeyF'] }
];
const bike = openingBike();
/** In the yard as a run opens, by the one canister: a press skips the landing, then over to the dry Cyclone with it. */
const cell = openingCell();
const from = { x: cell.x, z: cell.z - 2.2 };
const yaw = (Math.atan2(bike.x - from.x, bike.z + 1 - from.z) * 180) / Math.PI;
const POUR = `${EARTH}&at=opening&shotpilot=${from.x.toFixed(2)}:0:${from.z.toFixed(2)}:${yaw.toFixed(1)}`;
const pours: Step[] = [
	{ frame: 14, down: ['KeyF'] },
	{ frame: 15, up: ['KeyF'] },
	{ frame: 24, down: ['KeyW', 'ShiftLeft'] },
	{ frame: 72, up: ['KeyW', 'ShiftLeft'] },
	{ frame: 78, down: ['KeyF'] }
];
const SCRAP = (kind: string) => `${TOWN}&shotscrap=${kind}`;
const works: Step[] = [{ frame: 24, down: ['KeyF'] }];
/** One of the two mines at the start, picked up, carried off from the other and set down. */
const MINE = `${TOWN}&shotmines=on&shotpilot=-292.8:0:1.9:90`;
const G = 56;
const sets: Step[] = [
	{ frame: 14, down: ['KeyF'] },
	{ frame: 16, up: ['KeyF'] },
	{ frame: 20, down: ['KeyA'] },
	{ frame: 46, up: ['KeyA'] },
	{ frame: G, down: ['KeyF'] }
];
/** On a roof with the beacon in hand. */
const ROOF = `${SHOT_CITY}&at=chase&death=off&beaconpose=carry&shotpilot=-1150:16.05:-250:0`;
const plants: Step[] = [{ frame: 30, down: ['KeyF'] }];

export default {
	'hands-wind': pose('A canister drawn back to be thrown', THROW, thrown, F + 7),
	'hands-wind-side': pose('...from the right', THROW, thrown, F + 7, SIDE),
	'hands-throw': pose('The canister leaving the hand', THROW, thrown, F + 12),
	'hands-throw-side': pose('...from the right', THROW, thrown, F + 12, SIDE),
	'hands-throw-on': pose('The arm following through', THROW, thrown, F + 17),
	'hands-throw-off': pose('As hands-throw, off', THROW + OFF, thrown, F + 12),
	'hands-pour': pose('A canister poured into the Cyclone', POUR, pours, 91, undefined, 50),
	'hands-pour-side': pose('...from the right', POUR, pours, 91, SIDE, 50),
	'hands-pour-off': pose('As hands-pour, off', POUR + OFF, pours, 91, undefined, 50),
	'hands-scrap': pose('Both hands at a dead car’s engine', SCRAP('car'), works, 66),
	'hands-scrap-side': pose('...from the right', SCRAP('car'), works, 66, SIDE),
	'hands-scrap-pull': pose('...and pulling it free', SCRAP('car'), works, 24 + 74, SIDE),
	'hands-scrap-low': pose('...at one by the ground', SCRAP('mower'), works, 66, SIDE),
	'hands-scrap-off': pose('As hands-scrap, off', SCRAP('car') + OFF, works, 66),
	'hands-mine': pose('A mine set down', MINE, sets, G + 18),
	'hands-mine-side': pose('...from the right', MINE, sets, G + 18, SIDE),
	'hands-mine-early': pose('...on its way down', MINE, sets, G + 14, SIDE),
	'hands-mine-off': pose('As hands-mine, off', MINE + OFF, sets, G + 18),
	'hands-beacon': pose('The targeting beacon planted', ROOF, plants, 49),
	'hands-beacon-side': pose('...from the right', ROOF, plants, 49, SIDE),
	'hands-beacon-front': pose('...from the front', ROOF, plants, 49, FRONT),
	'hands-beacon-off': pose('As hands-beacon, off', ROOF + OFF, plants, 49)
} satisfies Record<string, Scenario>;
