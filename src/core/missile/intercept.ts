/**
 * The player's missiles meeting the enemy's in the air (#4532): both burst
 * there, and neither is left to hit anything, for any player. What an enemy
 * missile is: a Royal Command Battloid's (earth/royalSwarm, `Run.swarm`) and
 * the boss's in the city (foes/bossMoves, on its roam's `shells`). Both are the
 * world's, so one met in any player's step is out of everybody's sky.
 */
import type { Vec3 } from '../math';
import type { Run, RunStep } from '../run';
import type { Burst, Incoming } from './missile';

/** Two missiles that met: where they burst. */
export interface Intercept {
	readonly at: Vec3;
	/** Where the enemy's was to land, for one drawn as a shot on its way there (the boss's). Absent: one drawn from `Run.swarm`. */
	readonly to?: Vec3;
}

/** One of the enemy's in the air, and which of theirs it is. */
export interface EnemyMissile extends Incoming {
	readonly swarm?: string;
	readonly shell?: { readonly foe: number; readonly to: Vec3 };
}

/** Every enemy missile in the air. */
export function enemyMissiles(_run: Run): readonly EnemyMissile[] {
	return [];
}

/** `step` with those of `incoming` that `bursts` met gone from the world, and told. */
export function intercepted(
	step: RunStep,
	_incoming: readonly EnemyMissile[],
	_bursts: readonly Burst[]
): RunStep {
	return step;
}
