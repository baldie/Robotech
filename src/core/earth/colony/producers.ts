/**
 * What a producer is (#4052). Each reads one whole step and reports what in it an Invid
 * could notice; it changes nothing and keeps nothing. It must go by the step's own facts,
 * never by a camera, a particle, a speaker, a frame or a graphics setting.
 */
import { STEP_MS } from '../../loop';
import type { Run, RunRules, RunStep } from '../../run';
import type { Fact } from './evidence';

export interface Told {
	/** The run as the step began. */
	readonly was: Run;
	/** The step, all of it done. */
	readonly step: RunStep;
	readonly rules: RunRules;
	/** The ledger's count for this step. */
	readonly tick: number;
}
export type Producer = (told: Told) => readonly Fact[];

/** What one with nothing to say says. */
export const NO_FACTS: readonly Fact[] = Object.freeze([]);

/** Ticks after this one that `at` (ms on the run's clock) comes, `run` being as this one left it: what `Fact.delay` wants. */
export const ticksTill = (at: number, run: Run): number =>
	Math.max(0, Math.ceil((at - run.clock) / STEP_MS - 1e-6));
