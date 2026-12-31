import type { Step } from '../../visual/capture.ts';
import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1596;

/**
 * The pilot climbing out of the Veritech and back in (#4084, `?climbout=on`):
 * the button pressed on `OUT`, then again on `IN`. `-off` is the same moment
 * without. A frame is a thirtieth of a second, the climb out 13 of them.
 */
const STREET = `${SHOT_CITY}&at=guardianstreet&death=off`;
const ON = '&climbout=on';
const OUT = 30;
const IN = 54;
const out: Step[] = [{ frame: OUT, press: ['KeyF'] }];
const pose = (about: string, frame: number, camera?: string, query = STREET + ON): Scenario => ({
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
	query: STREET + ON,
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
/** From ahead and to its left, where they come down. */
const SIDE = 'craft,17,~215,-4,-3';
/** The Veritech parked 17 m to the right of it, another player's (debug). */
const OTHER = 'craft,34,~245,-4,-3';

export default {
	'climb-out': pose('Out of the Guardian', OUT + 5, SIDE),
	'climb-out-chase': pose('...as the player sees it', OUT + 7),
	'climb-out-land': pose('...landing beside it, as the player sees it', OUT + 11),
	'climb-out-off': pose('As climb-out, off: stood there already', OUT + 5, SIDE, STREET),
	'climb-out-battloid': battloid('Out of the Battloid', 28),
	'climb-in': pose('Back up into the Guardian', IN + 9, SIDE),
	'climb-in-chase': pose('...as the player sees it', IN + 5),
	'climb-out-mp': pose(
		"Another player's pilot out of their Guardian",
		OUT + 5,
		OTHER,
		`${STREET}${ON}&mpghosts=1&mpghostpark=on`
	),
	'climb-out-phone': {
		...pose('Out of the low-power Guardian, whose canopy stays shut', OUT + 4, SIDE),
		device: 'phone-landscape'
	},
	'climb-in-battloid': battloid('Back up into the Battloid', 36)
} satisfies Record<string, Scenario>;
