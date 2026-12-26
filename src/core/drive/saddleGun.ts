/**
 * The Cyclone's saddle gun (#3270): stub.
 */
import type { RunRules, RunStep } from '../run';

export const SADDLE = { arc: 0.16, range: 80 } as const;

export function saddleFires(step: RunStep, _press: boolean, _rules: RunRules): RunStep {
	return step;
}
