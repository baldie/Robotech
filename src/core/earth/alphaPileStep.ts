/** Stub (#4368): the pile's part of `stepRun`, to come. */
import type { Run, RunRules, RunStep } from '../run';
import type { PartOffer } from './alphaPile';

export const partNow = (_run: Run, _rules: RunRules): PartOffer | null => null;
export const broughtHome = (step: RunStep, _rules: RunRules): RunStep => step;
