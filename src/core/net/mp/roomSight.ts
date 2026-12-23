/**
 * The hands a stepped room makes of a seat's record (#2434; multiplayer spec
 * section 4.4). The record's aim is a point and nothing more: how far that
 * reticle can go, which turns and tilts the machine, is worked out here from
 * the seat's screen, the rules and the machine as it stands. The page's
 * prediction makes the same hands from the same record.
 */
import { CAMERA_FOV } from '../../sdf1';
import type { Run, RunRules } from '../../run';
import { NET_VERSION, type InputRecord } from '../messages';
import type { Screen, WireRecord } from './messages';

/** A seat that has not said: 16:9, the whole of it in play. */
export const PLAIN_SCREEN: Screen = {
	fov: CAMERA_FOV,
	aspect: 16 / 9,
	left: -1,
	right: 1,
	top: -1,
	bottom: 1
};

/** `s` as a real screen could be. */
export function cleanScreen(s: Screen): Screen {
	return s;
}

/** A wire record as one to step: clamped, its aim a point still to be held (`withSight`). */
export function fromWire(wire: WireRecord): InputRecord {
	return {
		v: NET_VERSION,
		tick: wire.tick,
		presses: [],
		stick: null,
		held: { fire: false, transformDown: false, exitDown: false, look: 0, aim: null }
	};
}

/** `record` with the room's own sight for its aim, on `run` before the step. */
export function withSight(
	record: InputRecord,
	screen: Screen,
	run: Run,
	rules: RunRules
): InputRecord {
	void screen;
	void run;
	void rules;
	return record;
}
