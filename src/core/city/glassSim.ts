/** The city's glass in the run (#2425): a typed stub, for the tests written first. */
import type { Run, RunRules, RunStep } from '../run';
import type { Break, Glass } from './glass';

/** What the glass did this step, for the eye and the ear. */
export interface GlassStep {
	/** The panes this step broke. */
	readonly broke: readonly Break[];
}

export class GlassSim {
	constructor(readonly glass: Glass | null) {}

	step(_was: Run, step: RunStep, _rules: RunRules): RunStep {
		return step;
	}
}
