// Intruder body language (#1394) on a real city's run: `?bodytalk=on` staged
// with pods loose round the beacon (#1315's `foes` stage), stepped by
// `stepRun` with recorded input. Core state only: no render, no screenshot.
import { describe, expect, it } from 'vitest';
import { allFoes } from '../body/foes';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import * as onFoot from '../onfoot';
import { stepRun, type Run, type RunInput, type RunRules } from '../run';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData, type GuardianCode } from '../net';
import { startRun } from '../net/start';
import { MIEN } from './mien';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };

const rulesFor = (search: string): RunRules =>
	buildCityRules(cityRulesData(search, { seed: 5, lowPower: false, arrival: true }), code);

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

describe('intruder body language on a run (#1394)', () => {
	const on = rulesFor('?cityseed=5&death=off&bodytalk=on');

	it('wires the rules: the mien, and hops only for a reason', () => {
		expect(on.mien).toBe(MIEN);
		expect(on.roam?.reasonedHops).toBe(true);
		const off = rulesFor('?cityseed=5&death=off');
		expect(off.mien).toBeNull();
		expect(off.roam?.reasonedHops).toBeUndefined();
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
