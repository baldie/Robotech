/**
 * The supplies' part of `stepRun` (#1811, moved out of core/run as it stood):
 * the pickups taken within reach once everything has moved (#443). `stepRun`
 * calls `scavenge` where it always has; the order list stays in core/run.
 */
import { legsDown } from '../guardian/mode';
import { bodyAt, capsOf } from '../playerMode';
import { loadBay } from './meters';
import { bayOf, reaches, SUPPLIES, supplyWanted, type Supply } from './supplies';
import { flying, type RunRules, type RunStep } from '../run';

/**
 * The supplies (#443), after everything has moved: the pilot on foot, or
 * the machine on its legs, takes one within reach whose bar is short of
 * full. It fills that bar, never past its max, and is gone for the run.
 * One in reach whose bar is full stays, and is reported (`full`, #868).
 * Never from the fighter, nor partway through the transform (#1400: legs
 * fully down, guardian/mode legsDown), and never once the run has ended.
 */
export function scavenge(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	if (
		!run.supplies?.length ||
		!run.meters ||
		!rules.supplies ||
		!flying(run.mission) ||
		run.death.mia
	)
		return step;
	const afoot = capsOf(run).body === 'pilot';
	// From its legs only, the transform finished (#1400): never mid-transform.
	if (!afoot && !legsDown(run.mode)) return step;
	const at = bodyAt(run);
	const tuning = rules.supplies.tuning ?? SUPPLIES;
	let { meters } = run;
	let taken: Supply[] | null = null;
	let full: Supply[] | null = null;
	for (const s of run.supplies) {
		if (!reaches(s, at, afoot, tuning)) continue;
		if (!supplyWanted(s.kind, meters)) {
			(full ??= []).push(s);
			continue;
		}
		const fill = tuning.fill[s.kind];
		meters = loadBay(meters, bayOf(s.kind), fill);
		(taken ??= []).push(s);
	}
	if (!taken) return full ? { ...step, full } : step;
	const supplies = run.supplies.filter((s) => !taken.includes(s));
	return {
		...step,
		run: { ...run, meters, supplies },
		supplied: taken,
		...(full ? { full } : {})
	};
}
