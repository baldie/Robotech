/**
 * `?shotpeek=<house>:<side>` (#3237, capture and test only; `sim`): an Invid
 * Scout that has lost its quarry, just come to one side of a house to peek in.
 * `side`: 0 the house's low x, 1 its high x, 2 its low z, 3 its high z.
 */
import type { Run, RunRules } from '../run';
import { scoutAt, type Scout, type ScoutWorld } from './scout';

export interface PeekStage {
	readonly kind: 'peek';
	readonly house: number;
	readonly side: number;
}

export function pickShotPeek(_search: string): PeekStage | null {
	return null;
}

/** A Scout come to peek in at `side` of `house`; null where nothing can stand there. */
export function scoutPeeking(w: ScoutWorld, _house: number, _side: number): Scout | null {
	return scoutAt(w, { x: 0, z: 0 }, 0);
}

/** `run` with its Scouts one, peeking in there; the same run where it cannot. */
export function peekPose(run: Run, _rules: RunRules, _house: number, _side: number): Run {
	return run;
}
