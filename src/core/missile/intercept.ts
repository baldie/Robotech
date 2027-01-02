/**
 * The player's missiles meeting the enemy's in the air (#4532): both burst
 * there, and neither is left to hit anything, for any player. What an enemy
 * missile is: a Royal Command Battloid's (earth/royalSwarm, `Run.swarm`) and
 * the boss's in the city (foes/bossMoves, on its roam's `shells`). Both are the
 * world's, so one met in any player's step is out of everybody's sky.
 */
import { allFoes, idOf, mapFoes } from '../body/foes';
import { STEP_MS } from '../loop';
import { add, clamp, scale, sub, type Vec3 } from '../math';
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
export function enemyMissiles(run: Run): readonly EnemyMissile[] {
	const out: EnemyMissile[] = (run.swarm ?? []).map(({ id, before, at }) => ({
		swarm: id,
		before,
		at
	}));
	allFoes(run).forEach((foe, k) => {
		for (const { leftMs, at: to, missile } of foe?.roam?.shells ?? []) {
			if (!missile) continue;
			const { from, travelMs } = missile;
			// Straight there at one speed, as it is drawn.
			const spot = (ms: number) => add(from, scale(sub(to, from), clamp(1 - ms / travelMs, 0, 1)));
			out.push({
				shell: { foe: idOf(foe!, k), to },
				before: spot(leftMs + STEP_MS),
				at: spot(leftMs)
			});
		}
	});
	return out;
}

/** `step` with those of `incoming` that `bursts` met gone from the world, and told. */
export function intercepted(
	step: RunStep,
	incoming: readonly EnemyMissile[],
	bursts: readonly Burst[]
): RunStep {
	const met = bursts.flatMap((b) =>
		b.met === undefined ? [] : [{ at: b.at, of: incoming[b.met]! }]
	);
	if (!met.length) return step;
	let { run } = step;
	const swarm = new Set(met.flatMap(({ of }) => of.swarm ?? []));
	if (swarm.size && run.swarm) run = { ...run, swarm: run.swarm.filter((m) => !swarm.has(m.id)) };
	for (const { of } of met) {
		if (!of.shell) continue;
		const { foe: id, to } = of.shell;
		run = mapFoes(run, (foe, k) => {
			if (!foe?.roam || idOf(foe, k) !== id) return foe;
			const gone = foe.roam.shells.findIndex((s) => s.missile && s.at === to);
			if (gone < 0) return foe;
			return {
				...foe,
				roam: { ...foe.roam, shells: foe.roam.shells.filter((_, i) => i !== gone) }
			};
		});
	}
	const intercepts: Intercept[] = met.map(({ at, of }) => ({
		at,
		...(of.shell ? { to: of.shell.to } : {})
	}));
	return { ...step, run, intercepts: [...(step.intercepts ?? []), ...intercepts] };
}
