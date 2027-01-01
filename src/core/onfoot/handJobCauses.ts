/**
 * What the hands of whoever is on foot are at this step (#4083, ./handJobs), read
 * off the step once everything in it has happened (core/run `stepRun`): each job's
 * own record says so. Nothing of the run but `Pilot.job` changes for it.
 */
import type { Vec3 } from '../math';
import { STEP_MS } from '../loop';
import type { RunRules, RunStep } from '../run';
import type { HandJob } from './handJobs';
import type { Pilot } from './pilot';

/** `step` with what its pilot on foot has their hands at. `filler`: where the tank they pour into opens. */
export function atWork(step: RunStep, rules: RunRules, filler: () => Vec3 | null): RunStep {
	const { run } = step;
	const { foot } = run;
	if (!foot) return step;
	const job = jobOf(step, foot, rules, filler);
	if (job === foot.job) return step;
	const { job: _was, ...rest } = foot;
	void _was;
	return { ...step, run: { ...run, foot: job ? { ...rest, job } : rest } };
}

function jobOf(
	step: RunStep,
	foot: Pilot,
	rules: RunRules,
	filler: () => Vec3 | null
): HandJob | undefined {
	const { run } = step;
	const { cells, scrap, mines, beacon, clock } = run;
	if (run.drive || run.death.mia || foot.tossed || foot.tumble || foot.slide) return undefined;
	const mine = step.mines?.planted && mines?.set.at(-1);
	if (mine) return { how: 'mine', ms: 0, at: mine.at };
	if (step.beacon?.planted && beacon?.planted)
		return { how: 'beacon', ms: 0, at: beacon.planted.at };
	if (step.cells?.thrown && cells?.thrown?.at(-1)?.thrownAt === clock)
		return { how: 'throw', ms: 0 };
	const was = foot.job;
	if (cells?.pressed) return { how: 'wind', ms: was?.how === 'wind' ? was.ms + STEP_MS : 0 };
	if (cells?.pourMs !== undefined) {
		const at = filler();
		return { how: 'pour', ms: cells.pourMs, ...(at ? { at } : {}) };
	}
	if (scrap?.at !== undefined) {
		const part = rules.scrap?.code.partNow(run, rules, scrap.at, true);
		const ms = scrap.spots.find((s) => s.place === scrap.at)?.heldMs ?? 0;
		return part ? { how: 'scrap', ms, at: { x: part.x, y: part.y, z: part.z } } : undefined;
	}
	// At the Alpha Fighter in its hangar (#4362): both hands in it, as in a part.
	const jet = run.hangarHold && rules.alphaHangar?.code.hangarAtHand(run, rules);
	if (jet) return { how: 'scrap', ms: run.hangarHold.heldMs, at: jet };
	// Only what goes on by itself is still being done with none of those.
	const goes = was?.how === 'throw' || was?.how === 'mine' || was?.how === 'beacon';
	return goes ? was : undefined;
}
