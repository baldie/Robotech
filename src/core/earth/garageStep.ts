/** Losing the Cyclone (#2902): stubs. */
import type { LiftDeckSample } from '../audio/liftDeck';
import type { Vec3 } from '../math';
import type { Run, RunRules, RunStep } from '../run';

/** Stub. */
export function cycloneLost(_was: Run, step: RunStep, _rules: RunRules): RunStep {
	return step;
}

/** Stub. */
export function waitingGarage(_run: Run, _rules: RunRules): Vec3 | null {
	return null;
}

/** Stub. */
export function garageSample(_run: Run, _rules: RunRules, _clock: number): LiftDeckSample | null {
	return null;
}
