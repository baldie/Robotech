/**
 * A shared world's scripted players (#2429), in a real city's rules: what the
 * tick's cost (`npm run budget:world`) and the snapshots' bytes (./worldBytes,
 * #2433) are both measured on.
 */
import { stepGuardian } from '../../guardian/guardian';
import { gunAim } from '../../guardian/view';
import * as onFoot from '../../onfoot';
import type { Run, RunInput, RunRules } from '../../run';
import { buildCityRules } from '../cityRules';
import { cityRulesData } from '../rules';
import { startRun } from '../start';

const SEED = 4242;

/** A city's rules, as a hosted room builds them. Nobody dies, so nobody's step goes quiet. */
export const cityRules = (): RunRules =>
	buildCityRules(
		cityRulesData(`?cityseed=${SEED}&death=off`, { seed: SEED, lowPower: false, arrival: true }),
		{ core: { stepGuardian }, view: { gunAim }, foot: onFoot }
	);

/** How player `k` starts: at the stick, or (every fourth) out on foot. The first is at the stick. */
export const starts = (rules: RunRules, k: number): Run =>
	startRun(rules, {
		from: 'chase',
		speed: 150,
		stages: k % 4 === 3 ? [{ kind: 'repair', pose: 'craft', out: null }] : [{ kind: 'song' }]
	});

/**
 * Player `k`'s hands at tick `t`: the stick and the look wander, the trigger
 * is held half the time. The first goes to Guardian (the dearest step), the
 * next to Battloid, the next stays in Fighter, the fourth walks.
 */
export function hands(k: number, t: number): RunInput {
	const u = t + k * 97;
	return {
		launch: () => false,
		intent: () => ({
			pitch: Math.sin(u / 37) * 0.3,
			yaw: Math.cos(u / 23) * 0.4,
			roll: 0,
			throttle: 0.7,
			boost: u % 90 < 20
		}),
		transform: () => t === 5 && k % 4 === 0,
		hold: () => t === 5 && k % 4 === 1,
		fire: () => u % 60 < 30,
		missile: () => u % 180 === 0,
		foot: () => ({ ...onFoot.STAND_STILL, forward: 1, turn: Math.sin(u / 61) * 0.02 })
	};
}
