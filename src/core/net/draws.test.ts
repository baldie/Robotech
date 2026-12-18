/**
 * The supply and raid draw is run state (#1980, multiplayer 4a item 2): where
 * a run's supplies lie and where its raids break in come from the rules' seed
 * and the run's own place in its sequence (`RunStart.draw`), never from how
 * many runs those rules have already started. A restart, a second seat or a
 * replay agrees.
 */
import { describe, expect, it } from 'vitest';
import { citySim } from '../city/simCity';
import { supplyDraws } from '../city/supplies';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { Run } from '../run';
import { stageHoles } from '../waves/raid';
import { buildCityRules } from './cityRules';
import { startRun, type RunStart } from './start';
import { cityRulesData, type GuardianCode } from '.';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim } };
const SEED = 4242;
const SEARCH = `?cityseed=${SEED}`;
const data = cityRulesData(SEARCH, { seed: SEED, lowPower: false, arrival: true });
const sim = citySim(SEARCH, SEED, { lowPower: false, graze: data.graze });
const rules = () => buildCityRules(data, code, { sim });

const START: RunStart = { from: 'arrival', speed: 150, stages: [] };

/** What a run's draws placed: its supplies, its raid seed, and the holes its first raids tear. */
function drawn(run: Run, r: ReturnType<typeof rules>) {
	const holes = stageHoles(run, r.raid, r.arrival, 3).raid?.holes ?? [];
	return { supplies: run.supplies, raid: run.raid?.seed, holes };
}

describe('the supply and raid draw is run state (#1980)', () => {
	it('gives two runs from one set of rules the same supplies and raid holes, in either order', () => {
		const a = rules();
		const first = startRun(a, START);
		const again = startRun(a, START);
		expect(first.supplies?.length).toBeGreaterThan(0);
		expect(first.raid).toBeTruthy();
		expect(drawn(again, a)).toEqual(drawn(first, a));
		// The run after it (the retry), started first from fresh rules: the same as from the first.
		const b = rules();
		const next = (r: ReturnType<typeof rules>) => startRun(r, { ...START, draw: first.draw ?? 0 });
		const retryFirst = next(b);
		const thenFirst = startRun(b, START);
		expect(drawn(thenFirst, b)).toEqual(drawn(first, a));
		expect(drawn(retryFirst, b)).toEqual(drawn(next(a), a));
		// ...and its supplies lie somewhere new.
		expect(retryFirst.supplies).not.toEqual(first.supplies);
	});

	it('draws in the order the page always has: the spare, then each run its raid and its supplies', () => {
		const r = rules();
		expect(r.spare).toBeTruthy();
		const seeds = supplyDraws(data.supplySeed);
		const order = Array.from({ length: 5 }, () => seeds());
		expect(r.spare!.seed).toBe(order[0]);
		const first = startRun(r, START);
		expect(first.raid!.seed).toBe(order[1]! >>> 0);
		const retry = startRun(r, { ...START, draw: first.draw ?? 0 });
		expect(retry.raid!.seed).toBe(order[3]! >>> 0);
	});
});
