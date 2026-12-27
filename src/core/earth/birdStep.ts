/**
 * The birds' part of `stepRun` (#3239; where they sit and how they fly is
 * ./birds): what this step was loud enough, or near enough, to send a flock up.
 *
 * It only ever reads the step and writes the flocks. Nothing here makes a noise
 * or a pulse, so no Invid can learn anything from a bird.
 */
import type { RunRules, RunStep } from '../run';
import { flocksAtStart, type BirdTuning, type Perch } from './birds';

/** The birds' rules, on Earth alone. */
export interface BirdRules {
	readonly tuning: BirdTuning;
	/** Their own code, as the flowers' is: only a run on Earth loads it. */
	readonly code: typeof BIRD_CODE;
	/** The town's perches, in `Flock.at`'s order. */
	readonly at: readonly Perch[];
	/** The middle of a house. */
	readonly house: (building: number) => { readonly x: number; readonly z: number };
}

/** A stub (#3239): the tests come first. */
const startled = (step: RunStep, rules: RunRules): RunStep => (void rules, step);

/** What `RunRules.birds` brings with it, for `stepRun`. */
export const BIRD_CODE = { flocksAtStart, startled } as const;
