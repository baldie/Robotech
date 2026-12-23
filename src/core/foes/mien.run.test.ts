// Intruder body language (#1394) on a real city's run: staged
// with pods loose round the beacon (#1315's `foes` stage), stepped by
// `stepRun` with recorded input. Core state only: no render, no screenshot.
import { describe, expect, it } from 'vitest';
import { allFoes } from '../body/foes';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import * as onFoot from '../onfoot';
import { stepRun, type Run, type RunInput, type RunRules } from '../run';
import { citySim } from '../city/simCity';
import { buildCityRules } from '../net/cityRules';
import { cityRoam } from '../guide/cityRoam';
import { CITY_BEHAVIOUR } from '../ai/behaviour';
import { cityRulesData, type GuardianCode } from '../net';
import { startRun } from '../net/start';
import { MIEN } from './mien';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };

const dataFor = (search: string) =>
	cityRulesData(search, { seed: 5, lowPower: false, arrival: true });
/** One city for every set of rules here: no switch below lays it out differently (#2713). */
const sim = citySim('?cityseed=5', 5, { lowPower: false, graze: dataFor('?cityseed=5').graze });
const rulesFor = (search: string): RunRules => buildCityRules(dataFor(search), code, { sim });

const still: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false })
};

function play(rules: RunRules, steps: number): Run[] {
	let run = startRun(rules, {
		from: 'chase',
		speed: 150,
		stages: [
			{ kind: 'beacon', pose: 'strike', fireIn: 600_000, shot: 'hatch' },
			{ kind: 'foes', count: 3 }
		]
	});
	const out = [run];
	for (let i = 0; i < steps; i++) {
		run = stepRun(run, still, rules).run;
		out.push(run);
	}
	return out;
}

const on = rulesFor('?cityseed=5&death=off');

describe('intruder body language on a run (#1394)', () => {
	it('wires the rules: the mien, and hops only for a reason', () => {
		expect(on.mien).toBe(MIEN);
		expect(on.roam?.reasonedHops).toBe(true);
		// Always on (#1485): a stale `?bodytalk=off` in a bookmark changes nothing.
		const old = rulesFor('?cityseed=5&death=off&bodytalk=off');
		expect(old.mien).toBe(MIEN);
		expect(old.roam?.reasonedHops).toBe(true);
	});

	// #2068: the page (main.ts roamFor) steps with a roam it builds through `cityRoam` itself,
	// the live table in it, not with buildCityRules' roam: the flag must come from that one brain.
	it("hops only for a reason in the browser game's roam too (#2068)", () => {
		const page = cityRoam(on.roam!.world, CITY_BEHAVIOUR, '?cityseed=5&death=off');
		expect(page?.reasonedHops).toBe(true);
		const deadly = cityRoam(on.roam!.world, CITY_BEHAVIOUR, '?cityseed=5');
		expect(deadly?.reasonedHops).toBe(true);
	});

	it('gives every roaming foe its mien on the fixed tick, the same run twice', () => {
		const a = play(on, 240);
		const b = play(on, 240);
		const last = a[a.length - 1]!;
		const foes = allFoes(last).filter((f) => f?.roam);
		expect(foes.length).toBeGreaterThan(1);
		for (const f of foes) expect(f!.mien).toBeTruthy();
		expect(allFoes(b[b.length - 1]!)).toEqual(allFoes(last));
	});
});

describe('a squat on a run is one move (#1514)', () => {
	it('a foe squatting at all, at any step of the run, neither moves nor turns that step', () => {
		const run = play(on, 1200);
		let squats = 0;
		for (let k = 0; k + 1 < run.length; k++) {
			const now = allFoes(run[k]!);
			const next = allFoes(run[k + 1]!);
			now.forEach((f, i) => {
				if (!f?.mien || f.mien.pose.crouch <= 0) return;
				squats++;
				const g = next[i]!;
				expect(g.position, `foe ${i} at step ${k}`).toEqual(f.position);
				expect(g.orientation, `foe ${i} at step ${k}`).toEqual(f.orientation);
			});
		}
		// A whole squat, down and up again (MIEN.peek: some 3.5 s), on this seed.
		expect(squats).toBeGreaterThan(150);
	});
});
