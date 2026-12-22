// The `?beaconpose=` capture poses stage what the Destroid fires at (#1282,
// pass 2): with no foe in them it held fire, so a capture could never show
// which way it shoots. Built on a real city's rules, as the page builds them.
import { describe, expect, it } from 'vitest';
import { citySim } from '../city/simCity';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { Vec3 } from '../math';
import { cityRulesData, type GuardianCode } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { BEACON, headingTo } from './beacon';
import { cutTimes, strikePose } from './cutscene';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const SEARCH = '?biome=city&cityseed=5&intro=0&at=chase';
const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: true });
const rules = buildCityRules(data, code, {
	sim: citySim(SEARCH, 5, { lowPower: false, graze: data.graze })
});
const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);
const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

describe('the beacon poses stage Zentraedi for the Destroid to fire at (#1282)', () => {
	it('`cut` from the fire shot: foes marked, the volley on them, the Monster facing them', () => {
		const run = startRun(rules, {
			from: 'chase',
			speed: 150,
			stages: [{ kind: 'beacon', pose: 'cut', fireIn: 1200, shot: 'fire' }]
		});
		const b = run.beacon!;
		const s = b.strike!;
		const beacon = b.planted!.at;
		const foes = [run.lead, ...(run.waves?.escorts ?? [])].filter((f) => !!f);
		expect(foes.length).toBe(2);
		expect(b.marked).toEqual([0, 1]);
		for (const f of foes) expect(flat(f.position, beacon)).toBeLessThanOrEqual(BEACON.markRadius);
		expect(s.held).toBeUndefined();
		expect(s.rounds.length).toBeGreaterThan(0);
		for (const r of s.rounds) {
			expect(flat(r.to, beacon)).toBeGreaterThanOrEqual(BEACON.safe - 1e-6);
			expect(Math.min(...foes.map((f) => flat(r.to, f.position)))).toBeLessThanOrEqual(
				BEACON.spread + 1e-6
			);
		}
		// At its fire beat it faces them, well away from the player's roof.
		const pose = strikePose(s, beacon, cutTimes(s).fire)!;
		const toFoes = headingTo(s.post, s.aim!);
		expect(turn(pose.yaw, toFoes)).toBeLessThan(0.01);
		expect(turn(toFoes, headingTo(s.post, beacon))).toBeGreaterThan(0.1);
	});

	it('`strike`: foes marked before the volley, its aim on them', () => {
		const run = startRun(rules, {
			from: 'chase',
			speed: 150,
			stages: [{ kind: 'beacon', pose: 'strike', fireIn: 1200, shot: 'hatch' }]
		});
		const b = run.beacon!;
		expect(b.phase).toBe('planted');
		expect(b.marked.length).toBeGreaterThan(0);
		const foes = [run.lead, ...(run.waves?.escorts ?? [])].filter((f) => !!f);
		const aim = b.strike!.aim!;
		expect(Math.min(...foes.map((f) => flat(aim, f.position)))).toBeLessThan(BEACON.spread);
	});
});
