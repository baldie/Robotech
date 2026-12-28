// A player's hands for the tests, and what any city's rules are made with. Nothing here
// builds a city: `stepWorld.checks` does as it loads, seconds each time, so a test that
// needs only these takes them from here (#3570).
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { cityRulesData, type GuardianCode } from '../net';
import * as onFoot from '../onfoot';
import { type RunInput } from '../run';

export const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
export const dataOf = (arrival: boolean, search = '') =>
	cityRulesData(`?cityseed=5${search}`, { seed: 5, lowPower: false, arrival });

/** Hands off everything but what `over` says. */
export const hands = (over: Partial<RunInput> = {}): RunInput => ({
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
	exit: () => false,
	foot: () => onFoot.STAND_STILL,
	...over
});
export const walking = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1 }) });
/** Foot down, whatever they drive (#3294). */
export const driving = hands({ foot: () => ({ ...onFoot.STAND_STILL, gas: true }) });
export const use = hands({ exit: () => true });
