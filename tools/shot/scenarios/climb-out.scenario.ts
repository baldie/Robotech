import type { Step } from '../../visual/capture.ts';
import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1596;

/**
 * The pilot climbing out of the Veritech and back in (#4084):
 * the button pressed on `OUT`, then again on `IN`. A frame is a thirtieth of a
 * second, the climb out 13 of them. `--query newveritech=off` is the old Veritech (#4342).
 */
const STREET = `${SHOT_CITY}&at=guardianstreet&death=off`;
const OUT = 30;
const IN = 54;
const out: Step[] = [{ frame: OUT, press: ['KeyF'] }];
const pose = (about: string, frame: number, camera?: string, query = STREET): Scenario => ({
	about: `${about} (#4084)`,
	query,
	steps: [...out, { frame: IN, press: ['KeyF'] }].filter((s) => s.frame < frame),
	frame,
	frameMs: 1000 / 30,
	...(camera ? { camera } : {})
});
/** The Battloid's, a tenth of a second a frame: stood up out of Guardian first. */
const battloid = (about: string, frame: number): Scenario => ({
	about: `${about} (#4084)`,
	query: STREET,
	steps: [
		{ frame: 2, down: ['KeyX'] },
		{ frame: 8, up: ['KeyX'] },
		{ frame: 26, press: ['KeyF'] },
		{ frame: 33, press: ['KeyF'] }
	].filter((s) => s.frame < frame),
	frame,
	frameMs: 100,
	camera: 'craft,20,~205,-4,-3'
});
/** The Fighter's, landed and stopped on its wheels first, a tenth of a second a frame. */
const fighter = (about: string, frame: number): Scenario => ({
	about: `${about} (#4341)`,
	query: `${SHOT_CITY}&at=landing&death=off`,
	steps: [
		{ frame: 1, down: ['ArrowDown'] },
		{ frame: 60, press: ['KeyF'] },
		{ frame: 67, press: ['KeyF'] }
	].filter((s) => s.frame < frame),
	frame,
	frameMs: 100,
	camera: 'craft,17,~145,-8,-1'
});
/** From ahead and to its left, where they come down. */
const SIDE = 'craft,17,~215,-4,-3';
/** The Veritech parked 17 m to the right of it, another player's (debug). */
const OTHER = 'craft,34,~245,-4,-3';

export default {
	'climb-out': pose('Out of the Guardian', OUT + 5, SIDE),
	'climb-out-chase': pose('...as the player sees it', OUT + 7),
	'climb-out-land': pose('...landing beside it, as the player sees it', OUT + 11),
	'climb-out-crouch': pose('...the knees bent as it lands (#4490)', OUT + 12, 'pilot,4,~235,-5'),
	'climb-out-battloid': battloid('Out of the Battloid', 28),
	'climb-in': pose('Back up into the Guardian', IN + 9, SIDE),
	'climb-in-chase': pose('...as the player sees it', IN + 5),
	'climb-out-mp': pose(
		"Another player's pilot out of their Guardian",
		OUT + 5,
		OTHER,
		`${STREET}&mpghosts=1&mpghostpark=on`
	),
	'climb-out-phone': {
		...pose('Out of the low-power Guardian, whose canopy stays shut', OUT + 4, SIDE),
		device: 'phone-landscape'
	},
	'climb-in-battloid': battloid('Back up into the Battloid', 36),
	'climb-out-fighter': fighter('Out of the landed Fighter', 62),
	'climb-in-fighter': fighter('Back up into the landed Fighter', 70)
} satisfies Record<string, Scenario>;
