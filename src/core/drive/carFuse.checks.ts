// What carFuse.test.ts and carFuse.sweep.test.ts share (#2713).
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import * as onFoot from '../onfoot';
import { stepRun, type Run, type RunInput, type RunStep } from '../run';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData, type GuardianCode } from '../net';
import { startRun } from '../net/start';

export const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
export const rules = buildCityRules(
	cityRulesData('?cityseed=5', { seed: 5, lowPower: false, arrival: true }),
	code
);
export const kit = rules.drive!;
/** The fuse, pinned so a change to it is deliberate: David's 5 s (#1853), lengthened to 12 s (#2050). */
export const FUSE = 12_000;

export const still: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
	foot: () => onFoot.STAND_STILL
};
export const getOut: RunInput = { ...still, exit: () => true };

/** The pilot at the wheel of a car whose health is gone, so its first step empties it. */
export const dying = (): Run =>
	startRun(rules, { from: 'chase', speed: 150, stages: [{ kind: 'drive', dying: true }] });

/** Steps `run` until a car blows (or `limit` steps): the step it blew on, or null. */
export function untilBlast(
	run: Run,
	input: (i: number) => RunInput = () => still,
	limit = 900
): { step: RunStep; steps: RunStep[] } | null {
	const steps: RunStep[] = [];
	for (let i = 0; i < limit; i++) {
		const out = stepRun(run, input(i), rules);
		steps.push(out);
		if (out.carBlasts?.length) return { step: out, steps };
		run = out.run;
	}
	return null;
}
