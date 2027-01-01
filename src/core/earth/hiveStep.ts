/** The hive's part of `stepRun` (#4365; the place is ./hive). */
import type { Run, RunRules } from '../run';
import type { Hive } from './hive';
import type { ScoutWorld } from './scout';

export interface HiveRules {
	readonly code: typeof HIVE_CODE;
	readonly at: Hive;
	/** The town as its guards know it: their rounds are the crater's. */
	readonly world: ScoutWorld;
}

const begun = (run: Run, _rules: RunRules): Run => run;

export const HIVE_CODE = { begun } as const;
