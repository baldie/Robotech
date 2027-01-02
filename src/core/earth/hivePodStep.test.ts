// What breaks a pod in the hive's wall, and one put down on its way out of it (#4502). The rest is core/net/hivePods.test.ts's.
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { startRun } from '../net/start';
import { use } from '../players/hands.checks';
import type { Run, RunStep } from '../run';
import { stepRun } from '../run';
import { riding, STILL } from './armourSkid.checks';
import { hiveRulesOf } from './hive.checks';
import { PODS } from './hivePods';
import { podFeet, podsStruck, podsWake } from './hivePodStep';
import { trooperAt } from './trooper';

const rules = hiveRulesOf(5);
const hive = rules.hive!.at;
const begun = startRun(rules, { from: 'deck', speed: 0, stages: [] });
const struck = (more: Partial<RunStep>) =>
	podsStruck({ run: begun, contact: null, hit: null, ...more }, hive);
/** `off` m out from pod `k`, and `along` the wall from it. */
const by = (k: number, off: number, along = 0) => {
	const { at, yaw } = hive.pods[k]!;
	const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
	return { x: at.x + s * off + c * along, y: at.y, z: at.z + c * off - s * along };
};

describe('what breaks a pod (#4502)', () => {
	it('is one blast beside it, and that breaks no other', () => {
		for (const along of [0, 2, 3.4, -3.4]) {
			const { run, pods } = struck({ mines: { blew: [by(4, 2, along)] } });
			expect(Object.keys(run.hive!.pods!)).toHaveLength(1);
			expect(pods!.shattered).toHaveLength(1);
		}
		expect(struck({ mines: { blew: [by(4, 12)] } }).run).toBe(begun);
	});

	it('is the first a round comes to, never one behind it, nor one it passes', () => {
		const shot = (from: ReturnType<typeof by>, to: ReturnType<typeof by>) =>
			struck({ blaster: { shot: { from, to, travelMs: 0, lands: 'world' } } }).run.hive!.pods;
		expect(shot(by(4, 15), by(4, 0))).toEqual({ 4: { hits: 1 } });
		expect(shot(by(4, 15, 3.6), by(4, 0, 3.6)) ?? {}).not.toHaveProperty('4');
	});

	it('is a jet’s guns too, which fits in by the big way', () => {
		const shot = { to: by(4, 0) } as never;
		const gun = { shots: [shot, shot, shot], from: by(4, 20), events: [] };
		expect(struck({ gun }).run.hive!.pods![4]!.broke).toBeDefined();
	});

	it('is nothing of the Invid’s', () => {
		const at = by(4, 1);
		const discs = [{ at }];
		expect(struck({ scouts: { discs, bursts: [at] } as never }).run).toBe(begun);
	});
});

it('lets one shot on its way out of its pod fall to the floor, and it fights no more', () => {
	const pod = hive.pods[4]!;
	const at = podFeet(pod);
	const one = trooperAt(rules.hive!.world, at, pod.yaw, 50, true);
	const out = {
		...{ ...one, guest: true as const, hive: true as const, position: at },
		hatch: { pod: 4, ms: 300, to: by(4, 4.6) },
		health: { ...one.health, left: 0 }
	};
	let run: Run = { ...begun, scouts: [out] };
	for (let t = 0; t < 3000 / STEP_MS; t++) run = stepRun(run, STILL, rules).run;
	const now = run.scouts!.find((s) => s.id === 50)!;
	expect(now.fell).toBe(true);
	expect(now.hatch).toBeUndefined();
	expect(now.position.y).toBeLessThan(0.05);
	expect(PODS.feet).toBeGreaterThan(0.05);
});

describe('a Cyclone rolling on into a pod (#4502)', () => {
	it.each([
		[2, 18],
		[4, 24],
		[9, 24]
	])('stops short of pod %i at %i m/s', (k, speed) => {
		const from = by(k, 24);
		const ride = riding(rules, from.x, from.z, hive.pods[k]!.yaw + Math.PI, speed);
		let run: Run = { ...ride, hive: begun.hive!, scouts: [] };
		const id = run.drive!.id;
		run = stepRun(run, use, rules).run;
		for (let t = 0; t < 240; t++) run = stepRun(run, STILL, rules).run;
		expect(run.drive, 'jumped off').toBeFalsy();
		const bike = run.cars!.find((c) => c.id === id)!;
		const { at, yaw } = hive.pods[k]!;
		const off = (bike.x - at.x) * Math.sin(yaw) + (bike.z - at.z) * Math.cos(yaw);
		expect(off, 'out of the cover (m)').toBeGreaterThan(PODS.proud);
	});
});

describe('one raid (#4502)', () => {
	const inside = { x: hive.x, y: 0, z: hive.z };
	const outside = { x: hive.x + 100, y: 0, z: hive.z };
	const wakes = { cleared: 9, woken: PODS.most, nextAt: 0 };
	const went = (alarm: boolean) => {
		const at = { at: inside, ms: 0, quietMs: 0 };
		const run: Run = { ...begun, scouts: [], hive: { alarm: alarm ? at : null, wakes } };
		const step = { run, contact: null, hit: null };
		return podsWake(step, hive, [outside], rules.hive!.world, 8).run.hive!;
	};
	it('goes on while the alarm does, in and out again, and is over once it settles', () => {
		expect(went(true).wakes).toEqual(wakes);
		expect(went(false).wakes).toBeUndefined();
	});

	it('gives back the turn of one that went to sleep again', () => {
		const at = { at: inside, ms: 0, quietMs: 0 };
		const was = {
			alarm: at,
			wakes: { cleared: 2, woken: 2, nextAt: 0 },
			pods: { 4: { hits: 1, stirs: 0 } }
		};
		const run: Run = { ...begun, scouts: [], hive: was };
		const now = podsWake({ run, contact: null, hit: null }, hive, [outside], rules.hive!.world, 8)
			.run.hive!;
		expect(now.pods).toEqual({ 4: { hits: 1 } });
		expect(now.wakes!.woken).toBe(1);
	});
});
