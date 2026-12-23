// What spareDeck.test.ts and spareDeck.sweep.test.ts share (#2713).
import { expect } from 'vitest';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { InputIntent } from '../input/intent';
import type { Vec3 } from '../math';
import * as onFoot from '../onfoot';
import { cityRulesData, type GuardianCode } from '../net';
import { buildCityRules } from '../net/cityRules';
import { createLatch, latch, replayInput, sampleInput } from '../net/input';
import { startRun } from '../net/start';
import { spareUp, stepReads, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { furthestHangar } from '../spare/spare';
import { startRoam } from '../guide/roam';

export const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
export const cityRules = (q: string): RunRules =>
	buildCityRules(
		cityRulesData(`?cityseed=5${q}`, { seed: 5, lowPower: false, arrival: true }),
		code
	);
export const rules = cityRules('&unhangar=on');
export const hangars = rules.spacy!.hangars;
export const level: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };

export interface Act {
	readonly exit?: boolean;
	readonly held?: boolean;
}

export function step(run: Run, act: Act, r: RunRules = rules, tick = 0): Run {
	const device: RunInput = {
		launch: () => false,
		intent: () => level,
		exit: () => !!act.exit,
		exitUp: () => false,
		exitDown: () => !!act.held,
		foot: () => onFoot.STAND_STILL
	};
	const record = sampleInput(device, tick, stepReads(run, r));
	const held = createLatch();
	latch(held, record);
	return stepRun(run, replayInput(held, record), r).run;
}

export function play(run: Run, act: Act, n: number, r: RunRules = rules): Run {
	for (let i = 0; i < n; i++) run = step(run, act, r, i);
	return run;
}

/** On foot on the street beside hangar `near`'s depot, the machine parked there; no foe. */
export function onFootBy(near: number, r: RunRules = rules): Run {
	const run = startRun(r, { from: 'chase', speed: 150, stages: [] });
	const h = r.spacy?.hangars[near] ?? hangars[near]!;
	const street = { x: h.at.x + h.out[0] * 40, y: h.ground, z: h.at.z + h.out[1] * 40 };
	const pilot = r.foot!.code.createPilot(street, 0);
	return {
		...run,
		arrival: run.arrival && { ...run.arrival, phase: 'flight' },
		lead: null,
		foot: pilot,
		footBefore: pilot
	};
}

/** The parked machine lost at `lost`: the spare's turn (core/run spareUp, as the hit that destroys it calls it). */
export const lose = (run: Run, lost: Vec3, r: RunRules = rules) => spareUp(run, lost, r)!;

/** A live foe `d` metres from hangar `i`'s lift, on the street, out across it from its depot. */
export function foeNear(run: Run, i: number, d: number, from: Run): Run {
	const h = hangars[i]!;
	const lead = from.lead!;
	const at = { x: h.at.x + h.out[0] * d, y: 10, z: h.at.z + h.out[1] * d };
	// Loose in the city (not on its arrival route), so it stays near.
	const loose = startRoam({ ...lead, position: at, before: at, drop: null }, rules.roam!);
	return { ...run, lead: loose };
}

/** The furthest hangar's index, asserted to be one. */
export function furthest(from: { x: number; z: number }): number {
	const f = furthestHangar(hangars, from);
	expect(f).toBeTypeOf('number');
	return f!;
}

/** The hangar the spare waits in, asserted to be one. */
export function deckOf(run: Run): number {
	expect(run.hangar?.deck).toBeTypeOf('number');
	return run.hangar!.deck!;
}

export const flatGap = (a: { x: number; z: number }, b: { x: number; z: number }) =>
	Math.hypot(a.x - b.x, a.z - b.z);
