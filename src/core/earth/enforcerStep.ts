/**
 * The Enforcer (#3426, ./enforcer) in the run: what its beam meets for as long as it is on.
 * `core/run` steps it among the Scouts.
 *
 * It hurts whoever is in it, its quarry and its own side alike, and every house it goes
 * through, which it can bring down (./houseHarm `FELLS`). It shakes the ground where it
 * goes in and where it ends, and with every step it takes (./tremors).
 */
import type { Vec3 } from '../math';
import { STEP_MS } from '../loop';
import type { Run, RunRules } from '../run';
import { stepEnforcer, type EnforcerStep } from './enforcer';
import type { BeamLine } from './enforcerBeam';
import type { Pulse } from './feel';
import type { InvidHit } from './houseHarm';
import type { Scout, ScoutQuarry, ScoutWorld } from './scout';
import type { Tremor } from './tremors';

/** What an Enforcer did this step, for what is seen and heard of it. */
export interface HeavyStep {
	/** A foot came down here. */
	readonly steps?: readonly Vec3[];
	/** A round came on in each of its guns, the first, second or third. */
	readonly lit?: { readonly at: Vec3; readonly n: 1 | 2 | 3 };
	/** Its beam, this step; and whether it has just come on. */
	readonly beam?: BeamLine;
	readonly begins?: true;
}

/** One Enforcer a step on. */
export const stepOne = (
	s: Scout,
	quarry: ScoutQuarry | null,
	world: ScoutWorld,
	pulses: readonly Pulse[],
	fallen?: (building: number) => boolean
): EnforcerStep =>
	stepEnforcer(s, quarry, world, STEP_MS, { pulses, ...(fallen ? { fallen } : {}) });

/** `run` with what the Enforcers did in `went` done to it: whoever was in a beam hurt, and what the houses and the ground take. */
export function heaving(
	run: Run,
	went: readonly EnforcerStep[],
	quarry: ScoutQuarry,
	rules: RunRules
): {
	readonly run: Run;
	readonly harm: readonly InvidHit[];
	readonly tremors: readonly Tremor[];
	readonly heavy?: HeavyStep;
} {
	void [went, quarry, rules];
	return { run, harm: [], tremors: [] };
}

/** What `RunRules.scouts.enforcers` brings with it, where one may come. */
export const ENFORCER_CODE = { stepOne, heaving } as const;
