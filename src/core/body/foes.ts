/**
 * The one foe list (#971 S4, audit #963): the wave's lead at 0, then its
 * escorts, in the order every system indexes them (the lock, the gun's tags,
 * `applyHit`'s victim, `BodyEvent.who`). Every place that walks the foes
 * walks this, so a slot added later (or a foe of a new kind) is in every one.
 *
 * Engine-free.
 */
import { leadAlive, type Lead } from '../guide/lead';
import type { Vec3 } from '../math';

/** What holds the foes: a run. */
export interface FoeHolder {
	readonly lead: Lead | null;
	readonly waves?: { readonly escorts: readonly Lead[] } | null;
}

/** Every foe slot: the lead (null before it comes, or in space), then the wave's escorts. */
export function allFoes(run: FoeHolder): readonly (Lead | null)[] {
	const escorts = run.waves?.escorts;
	return escorts?.length ? [run.lead, ...escorts] : [run.lead];
}

/**
 * Where every live foe stands (#1181): the lead and every escort, whatever
 * kind (pod, Glaug, power armour), none that is down or not yet come.
 */
export function foeSpots(run: FoeHolder): Vec3[] {
	return allFoes(run)
		.filter(leadAlive)
		.map((f) => f.position);
}

/** `run` with the foe at `index` (0 the lead) replaced by `foe`. */
export function withFoe<R extends FoeHolder>(run: R, index: number, foe: Lead): R {
	if (index === 0) return { ...run, lead: foe };
	const waves = run.waves!;
	const escorts = waves.escorts.map((e, k) => (k === index - 1 ? foe : e));
	return { ...run, waves: { ...waves, escorts } };
}

/** `run` with every foe slot replaced by `foes` (as `allFoes` lists them). */
export function withFoes<R extends FoeHolder>(run: R, foes: readonly (Lead | null)[]): R {
	const [lead, ...escorts] = foes;
	return {
		...run,
		lead: lead ?? null,
		...(run.waves ? { waves: { ...run.waves, escorts: escorts as Lead[] } } : {})
	};
}

/** `run` with `fn` applied to every foe slot (index as `allFoes`); the same run when none changed. */
export function mapFoes<R extends FoeHolder>(
	run: R,
	fn: (foe: Lead | null, index: number) => Lead | null
): R {
	const was = allFoes(run);
	const now = was.map(fn);
	return now.some((f, k) => f !== was[k]) ? withFoes(run, now) : run;
}
