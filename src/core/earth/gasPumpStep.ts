/** The gas pumps' part of `stepRun` (#4019; the rules are ./gasPumps). Stub. */
import type { RunRules, RunStep } from '../run';
import type { GasPumpTuning, GasStation } from './gasPumps';

/** The pumps' rules, on Earth alone. */
export interface GasPumpRules {
	readonly tuning: GasPumpTuning;
	readonly code: typeof GAS_PUMP_CODE;
	readonly at: readonly GasStation[];
}
const pumpsGo = (step: RunStep, _rules: RunRules): RunStep => step;
const pumpsStruck = (step: RunStep, _rules: RunRules): RunStep => step;
export const GAS_PUMP_CODE = { pumpsGo, pumpsStruck } as const;
