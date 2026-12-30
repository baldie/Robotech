/**
 * What the page asks of the run about pouring Protoculture on Earth (#3457):
 * is the pilot pouring, and does the tank's chime still play. Apart from
 * ./earthCells, which loads with the sounds: this one is in the first load.
 */
import { tankFull } from '../earth/cells';
import { worldHeld, type Run, type RunRules, type RunStep } from '../run';

/**
 * Whether the pilot is actively pouring Protoculture into the Cyclone's tank right now.
 * A run that stops mid-pour (MIA, the victory stamp, End run, a cutscene) keeps its last
 * `pourMs`, so a held one is never pouring. MIA is asked on its own: in a shared world
 * the rest play on and `worldHeld` says no.
 */
export function isPouring(run: Run, rules: RunRules, active: boolean): boolean {
	if (!active || !run.cells || !run.tank) return false;
	if (run.death.mia || worldHeld(run, rules)) return false;
	if (run.cells.pourMs === undefined) return false;
	if (tankFull(run.tank)) return false;
	return run.cells.belt > 0 || !!run.cells.pod;
}

/**
 * Whether `step.cells?.filled` should keep today's Protoculture chime: always
 * before `earth_pour_loop` has decoded, and once it has, only when the tank
 * reaches full (holding the place of the not-yet-supplied `earth_tank_full`).
 */
export function tankFullChimeDue(
	step: {
		readonly run: Pick<Run, 'tank'>;
		readonly cells?: Pick<NonNullable<RunStep['cells']>, 'filled'>;
	},
	pourReady: boolean
): boolean {
	if (!step.cells?.filled) return false;
	if (!pourReady) return true;
	return !!step.run.tank && tankFull(step.run.tank);
}
