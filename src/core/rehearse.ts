/**
 * The run's first steps, taken once behind the loading card and thrown away
 * (#3180). The card holds the run (core/biomeCard), so its first real step used to
 * fall in the frame the cover lifts, and a browser compiles code the first time it
 * runs: one long frame, just as the controls are the player's. A step is made
 * from the record alone, and stands the city up as that record has it before it
 * starts, so one nobody keeps leaves nothing behind.
 */
import { cardHolds } from './biomeCard/card';
import { stepRun, type Run, type RunInput, type RunRules } from './run';

/** More than one: some of the step's work is every other tick, or answers the one before. */
export const REHEARSED_STEPS = 4;

const HANDS_OFF: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false })
};

/** Steps `run`, held by its card, as if the card were gone, and keeps nothing. No other run is touched. */
export function rehearse(run: Run, rules: RunRules): void {
	if (!run.card || !cardHolds(run.card)) return;
	let next: Run = { ...run, card: null };
	for (let k = 0; k < REHEARSED_STEPS; k++) next = stepRun(next, HANDS_OFF, rules).run;
}
