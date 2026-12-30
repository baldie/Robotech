// What invidWaves.test.ts and invidWaves.sweep.test.ts share (#2906): a run with its waves, and ways to play it.
import { expect } from 'vitest';
import { citySim } from '../city/simCity';
import { TIERS } from '../combat/damage';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import {
	applyHit,
	endlessRun,
	stepRun,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../run';
import { outwards, RINGS } from './land';
import { scoutUp } from './scout';
import { apart, townOf } from './scout.checks';

const SEED = 5;
export const { sim, world } = townOf(SEED);
const own = (words: string) => `?biome=earth&cityseed=${SEED}${words}`;
/** Rules whose start is not the visit's: a town of their own, for its spawn. */
export function rulesFor(words: string, seed = SEED): RunRules {
	const search = own(words).replace(`cityseed=${SEED}`, `cityseed=${seed}`);
	const data = cityRulesData(search, { seed, lowPower: false, arrival: false });
	return buildCityRules(data, code, {
		sim: citySim(search, seed, { lowPower: false, graze: data.graze })
	});
}
export const rules = rulesFor('&at=chase');
/** A run as the menu starts one; with its waves, or this fails. */
export function begin(r = rules, draw = 0): Run {
	const run = startRun(r, { from: 'deck', speed: 0, stages: [], draw });
	expect(run.waves, 'the run has waves').toMatchObject({ escorts: [], phaseMs: 0 });
	return run;
}
export const STILL = hands();
export const RIDE = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1, gas: true }) });

type Seen = (step: RunStep, tick: number) => Run | void;
/** `run` on for `seconds`, or until it is lost; `each` may stage what follows a step. */
export function play(
	run: Run,
	seconds: number,
	input: RunInput = STILL,
	each: Seen = () => {},
	r = rules
) {
	for (let t = 0; t < seconds * 60 && !run.death.mia; t++) {
		const step = stepRun(run, input, r);
		run = each(step, t) ?? step.run;
	}
	return run;
}
/** The pilot off the Cyclone, stood far from anything that walks its rounds. */
export function hidden(run: Run, spot = { x: 0, y: 0, z: 560 }): Run {
	expect(run.drive).toBeDefined();
	const out = placePilot(run, rules, spot, 0);
	expect(out.drive).toBeUndefined();
	return out;
}
export const up = (run: Run) => (run.scouts ?? []).filter(scoutUp);
export const kill = (run: Run, id: number): Run => {
	const target = run.scouts?.find((s) => s.id === id);
	const damage = Math.max(TIERS.grunt, (target?.health.max ?? TIERS.grunt) * 4);
	return applyHit(run, { victim: { kind: 'scout', id }, damage }, rules).run;
};
export const killAll = (run: Run): Run => up(run).reduce((r, s) => kill(r, s.id), run);
/** `run` with the lull called off: its next wave setting out. */
export const READY = hands({ ready: () => true });
export function nextWave(run: Run): Run {
	const after = play(killAll(run), 0.1);
	const lulled = after.waves!.phase === 'won' ? endlessRun(after) : after;
	expect(lulled.waves!.phase).toBe('quiet');
	const out = play(lulled, 0.1, READY);
	expect(out.waves!.phase).toBe('fighting');
	return out;
}

/**
 * `seconds` from the chase on: hidden till they are all in town and have had a look round,
 * then beaten. No Invid is ever stuck; the waves that ended, and the run.
 */
export function playWaves(seconds: number): { readonly ended: number[]; readonly run: Run } {
	let run = hidden(begin());
	const idle = new Map<number, number>();
	const ended: number[] = [];
	const met = new Set<number>();
	run = play(run, seconds, READY, ({ run: now, waves }) => {
		if (waves?.cleared != null) ended.push(waves.cleared);
		for (const s of up(now)) {
			// (One bent over a Flower of Life stands there a while, #3228: ./flowerTend.test has how long.)
			const stands = !s.mind.tends && apart(s.position, s.before.position) < 1e-4;
			const still = stands ? (idle.get(s.id) ?? 0) + 1 : 0;
			idle.set(s.id, still);
			expect(still, `${s.id} stands at ${JSON.stringify(s.position)}`).toBeLessThan(60 * 6);
			if (outwards(s.position.x, s.position.z) < RINGS.green[1] + 25) met.add(s.id);
		}
		const { phase, phaseMs } = now.waves!;
		if (phase === 'won') return endlessRun(now);
		if (phase !== 'fighting' || phaseMs < 115_000) return undefined;
		expect(up(now).every((s) => met.has(s.id))).toBe(true);
		return killAll(now);
	});
	return { ended, run };
}
