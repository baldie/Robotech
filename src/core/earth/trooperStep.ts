/**
 * The Shock Troopers (#3425, ./trooper) in the run: what shakes the ground for them to
 * feel, and what the discs they let go meet. `core/run` steps them among the Scouts.
 *
 * A disc hurts the player, breaks a window, and takes a little off a house, which it
 * sets smoking and can never bring down (./houseHarm `FELLS`).
 */
import type { RunStep } from '../run';
import type { Shake } from './trooper';

/** What shakes the ground, and how far off that is felt under it (m). Guesses. */
export const SHAKES = {
	/** A pilot's feet at a jog and at a sprint; at a walk or crouched, nothing. */
	jog: 38,
	sprint: 55,
	walk: 3.2,
	/** A Cyclone with its engine running, and its armour's own feet from `stride` m/s. */
	engine: 110,
	armour: 70,
	stride: 2,
	/** A missile, a mine or a car going off. */
	blast: 150
} as const;

/** What this step shook the ground with. */
export function shakesOf(step: RunStep): Shake[] {
	return step.run.clock < 0 ? [{ at: step.run.craft.position, reach: 0 }] : [];
}

/** What `RunRules.scouts.troopers` brings with it, where there are any. */
export const TROOPER_CODE = { shakesOf } as const;
